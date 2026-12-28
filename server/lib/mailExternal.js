import { createHash, randomUUID } from 'node:crypto'
import { externalMailEnabled } from './config.js'
import { getPool } from './db.js'
import { findAccountById } from './accounts.js'
import { getAccessProfile, hasCapability } from './access.js'
import { deliveryDecision, emailAddressHash } from './notifications/store.js'
import {
  deliveryFailure,
  sendTemplatedEmail,
} from './notifications/transport.js'
import { externalUnsubscribeUrl } from './notifications/unsubscribe.js'

const EXTERNAL_CAPABILITY = 'mail.external.send'

function iso(value = new Date()) {
  return new Date(value).toISOString()
}

function limit(env, name, fallback) {
  const parsed = Number(env?.[name] ?? fallback)
  if (!Number.isInteger(parsed) || parsed < 1) return fallback
  return parsed
}

export function startOfUtcDay(now = new Date()) {
  const day = new Date(now)
  day.setUTCHours(0, 0, 0, 0)
  return day
}

function nextUtcDay(now) {
  const next = new Date(now)
  next.setUTCHours(24, 0, 0, 0)
  return next
}

export function nextDeliveryQueue(index) {
  return index % 2 === 0 ? 'member' : 'external'
}

export function reviewContextHash(input) {
  const permitted = (input.permitted || [])
    .map((item) =>
      item.kind === 'external'
        ? `e:${item.addressKey}`
        : `a:${item.accountId}:${item.typed ? 't' : 'd'}`,
    )
    .sort()
  return createHash('sha256')
    .update(
      JSON.stringify({
        v: 1,
        revision: input.revision,
        title: input.title,
        message: input.message,
        actionUrl: input.actionUrl || null,
        scopeType: input.scopeType,
        wgSlug: input.wgSlug || null,
        accountIds: [...(input.accountIds || [])].sort(),
        external: [...(input.external || [])].sort(),
        permitted,
        excluded: input.excluded || 0,
        from: input.from || '',
        replyTo: input.replyTo || '',
        externalSendEnabled: Boolean(input.externalSendEnabled),
      }),
    )
    .digest('hex')
}

export function senderConfig(env = process.env) {
  return {
    from: String(env.EMAIL_FROM || ''),
    replyTo: String(env.EMAIL_REPLY_TO || ''),
  }
}

export async function externalAddressBlocked(client, addressKey, category) {
  const hash = emailAddressHash(addressKey)
  const member = await client.query(
    'SELECT 1 FROM email_suppressions WHERE address_hash = $1 LIMIT 1',
    [hash],
  )
  if (member.rowCount) return 'global'
  const rows = await client.query(
    `SELECT scope FROM mail_external_suppressions
      WHERE address_key = $1
        AND (scope = 'global' OR (scope = 'category' AND category = $2))
      LIMIT 1`,
    [addressKey, category],
  )
  return rows.rows[0]?.scope || null
}

export async function upsertDestination(client, addressKey) {
  const hash = emailAddressHash(addressKey)
  const { rows } = await client.query(
    `INSERT INTO mail_external_destinations(address_key, address, address_hash)
     VALUES ($1, $1, $2)
     ON CONFLICT (address_key) DO UPDATE
       SET address = CASE
             WHEN mail_external_destinations.address_redacted_at IS NULL
               THEN mail_external_destinations.address
             ELSE EXCLUDED.address
           END,
           address_hash = EXCLUDED.address_hash,
           address_redacted_at = NULL
     RETURNING id`,
    [addressKey, hash],
  )
  return rows[0].id
}

export async function suppressExternalAddress({
  addressKey,
  scope,
  category = null,
  reason,
  providerEventId = null,
  createdBy = null,
  client = null,
}) {
  const db = client || getPool()
  if (!db) return { created: false }
  const eventId = providerEventId ? String(providerEventId).slice(0, 255) : null
  if (eventId) {
    const existing = await db.query(
      `SELECT 1 FROM mail_external_suppressions
        WHERE provider_event_id = $1 LIMIT 1`,
      [eventId],
    )
    if (existing.rowCount) return { created: false, duplicate: true }
  }
  const { rows } = await db.query(
    `INSERT INTO mail_external_suppressions(
       address_key, scope, category, reason, provider_event_id, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [addressKey, scope, category, reason, eventId, createdBy],
  )
  return { created: Boolean(rows[0]), duplicate: !rows[0] }
}

function publicExternal(row) {
  if (!row) return null
  return {
    id: row.id,
    destinationId: row.destination_id,
    snapshotId: row.snapshot_id,
    draftId: row.draft_id,
    authorId: row.author_id,
    category: row.category,
    attempts: row.attempts,
    status: row.status,
    availableAt: row.available_at,
    leaseUntil: row.lease_until,
    lastErrorCode: row.last_error_code,
  }
}

async function sendCounts(client, since) {
  const { rows } = await client.query(
    `SELECT
       (
         SELECT count(*) FROM notification_outbox
          WHERE status = 'sent' AND sent_at >= $1
       ) + (
         SELECT count(*) FROM mail_external_outbox
          WHERE status = 'sent' AND sent_at >= $1
       ) + (
         SELECT count(*) FROM notification_outbox
          WHERE status = 'sending' AND lease_until > now()
       ) + (
         SELECT count(*) FROM mail_external_outbox
          WHERE status = 'sending' AND lease_until > now()
       ) AS shared,
       (
         SELECT count(*) FROM mail_external_outbox
          WHERE (status = 'sent' AND sent_at >= $1)
             OR (status = 'sending' AND lease_until > now())
       ) AS external`,
    [iso(since)],
  )
  return {
    shared: Number(rows[0]?.shared || 0),
    external: Number(rows[0]?.external || 0),
  }
}

export async function countExternalSentSince(since) {
  const pool = getPool()
  if (!pool) return 0
  const { rows } = await pool.query(
    `SELECT count(*) AS count FROM mail_external_outbox
      WHERE status = 'sent' AND sent_at >= $1`,
    [iso(since)],
  )
  return Number(rows[0]?.count || 0)
}

export async function claimDueExternal({
  now = new Date(),
  env = process.env,
  globalRemaining = Number.POSITIVE_INFINITY,
} = {}) {
  if (!externalMailEnabled(env)) return { item: null, paused: true }
  if (globalRemaining <= 0) return { item: null, capped: true }
  const pool = getPool()
  if (!pool) return { item: null }
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('youngo-external-budget'))",
    )
    const counts = await sendCounts(client, startOfUtcDay(now))
    if (
      counts.external >= limit(env, 'EMAIL_EXTERNAL_MAX_PER_DAY', 100) ||
      counts.shared >= limit(env, 'EMAIL_MAX_PER_DAY', 500)
    ) {
      await client.query('COMMIT')
      return { item: null, capped: true }
    }
    const { rows } = await client.query(
      `SELECT item.*
         FROM mail_external_outbox item
        WHERE item.status IN ('queued', 'retry')
          AND item.available_at <= $1
          AND NOT EXISTS (
            SELECT 1 FROM mail_external_outbox active
             WHERE active.destination_id = item.destination_id
               AND active.status = 'sending'
          )
        ORDER BY item.available_at, item.created_at, item.id
        LIMIT 1
        FOR UPDATE OF item SKIP LOCKED`,
      [iso(now)],
    )
    const row = rows[0]
    if (!row) {
      await client.query('COMMIT')
      return { item: null }
    }
    const addressCap = limit(env, 'EMAIL_EXTERNAL_MAX_PER_ADDRESS_PER_DAY', 3)
    const authorCap = limit(env, 'EMAIL_EXTERNAL_MAX_PER_AUTHOR_PER_DAY', 50)
    const addressCount = Number(
      (
        await client.query(
          `SELECT count(*) AS count FROM mail_external_outbox
            WHERE destination_id = $1
              AND ((status = 'sent' AND sent_at >= $2)
                OR (status = 'sending' AND lease_until > now()))`,
          [row.destination_id, iso(startOfUtcDay(now))],
        )
      ).rows[0].count,
    )
    const authorCount = Number(
      (
        await client.query(
          `SELECT count(*) AS count FROM mail_external_outbox
            WHERE author_id = $1
              AND ((status = 'sent' AND sent_at >= $2)
                OR (status = 'sending' AND lease_until > now()))`,
          [row.author_id, iso(startOfUtcDay(now))],
        )
      ).rows[0].count,
    )
    if (addressCount >= addressCap || authorCount >= authorCap) {
      await client.query(
        `UPDATE mail_external_outbox
            SET status = 'retry', available_at = $2, lease_until = NULL,
                last_error_code = $3, last_error_at = $4
          WHERE id = $1`,
        [
          row.id,
          iso(nextUtcDay(now)),
          addressCount >= addressCap
            ? 'address_rate_limit'
            : 'author_rate_limit',
          iso(now),
        ],
      )
      await client.query('COMMIT')
      return { item: null, deferred: true }
    }
    const leaseUntil = new Date(new Date(now).getTime() + 5 * 60 * 1000)
    const updated = await client.query(
      `UPDATE mail_external_outbox
          SET status = 'sending', attempts = attempts + 1, lease_until = $2
        WHERE id = $1
        RETURNING *`,
      [row.id, iso(leaseUntil)],
    )
    await client.query('COMMIT')
    return { item: publicExternal(updated.rows[0]) }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

async function claimIsCurrent(item) {
  const pool = getPool()
  const { rowCount } = await pool.query(
    `SELECT 1 FROM mail_external_outbox
      WHERE id = $1 AND attempts = $2 AND status = 'sending'
        AND lease_until > now()`,
    [item.id, item.attempts],
  )
  return rowCount > 0
}

async function updateExternal(item, changes) {
  const pool = getPool()
  const columns = {
    status: 'status',
    availableAt: 'available_at',
    leaseUntil: 'lease_until',
    providerMessageId: 'provider_message_id',
    lastErrorCode: 'last_error_code',
    lastErrorAt: 'last_error_at',
    sentAt: 'sent_at',
    attempts: 'attempts',
  }
  const entries = Object.entries(changes).filter(([key]) => columns[key])
  const values = entries.map(([, value]) => value)
  const sets = entries.map(([key], index) => `${columns[key]}=$${index + 1}`)
  values.push(item.id, item.attempts)
  const result = await pool.query(
    `UPDATE mail_external_outbox SET ${sets.join(', ')}
      WHERE id = $${values.length - 1}
        AND attempts = $${values.length}
        AND status = 'sending'
        AND lease_until > now()`,
    values,
  )
  return result.rowCount > 0
}

async function addAttempt(item, outcome, details = {}) {
  const pool = getPool()
  await pool.query(
    `INSERT INTO mail_external_delivery_attempts(
       outbox_id, attempt_number, outcome, provider_message_id, response_code
     ) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (outbox_id, attempt_number) DO NOTHING`,
    [
      item.id,
      item.attempts,
      outcome,
      String(details.providerMessageId || '').slice(0, 255) || null,
      String(details.responseCode || '').slice(0, 80) || null,
    ],
  )
}

function messageDomain(env) {
  const configured = String(env.EMAIL_MESSAGE_DOMAIN || '').trim()
  if (configured && !/[\s<>]/.test(configured)) return configured
  try {
    return new URL(env.APP_ORIGIN || 'http://localhost:5173').hostname
  } catch {
    return 'localhost'
  }
}

async function finish(item, changes, outcome, details) {
  if (!(await updateExternal(item, changes))) return { status: 'stale_claim' }
  await addAttempt(item, outcome, details)
  return { status: changes.status === 'retry' ? 'retry' : changes.status }
}

export async function processExternalMail(item, env = process.env) {
  if (!externalMailEnabled(env)) {
    const released = await updateExternal(item, {
      status: 'queued',
      attempts: Math.max(Number(item.attempts) - 1, 0),
      leaseUntil: null,
    })
    return { status: released ? 'paused' : 'stale_claim' }
  }
  if (!(await claimIsCurrent(item))) return { status: 'stale_claim' }
  const author = await findAccountById(item.authorId)
  const access = author ? await getAccessProfile(author) : null
  const authorActive =
    author &&
    author.hub_access_status === 'active' &&
    !['expired', 'terminated', 'rejected'].includes(author.membership_status)
  if (!authorActive || !hasCapability(access, EXTERNAL_CAPABILITY)) {
    return finish(
      item,
      {
        status: 'cancelled',
        leaseUntil: null,
        lastErrorCode: 'authority_revoked',
        lastErrorAt: iso(),
      },
      'suppressed',
      { responseCode: 'authority_revoked' },
    )
  }
  const pool = getPool()
  const destination = (
    await pool.query(
      `SELECT address, address_key, address_redacted_at
         FROM mail_external_destinations WHERE id = $1`,
      [item.destinationId],
    )
  ).rows[0]
  if (!destination || destination.address_redacted_at || !destination.address) {
    return finish(
      item,
      {
        status: 'failed',
        leaseUntil: null,
        lastErrorCode: 'address_unavailable',
        lastErrorAt: iso(),
      },
      'rejected',
      { responseCode: 'address_unavailable' },
    )
  }
  const client = await pool.connect()
  try {
    const blocked = await externalAddressBlocked(
      client,
      destination.address_key,
      item.category,
    )
    if (blocked) {
      return await finish(
        item,
        {
          status: 'suppressed',
          leaseUntil: null,
          lastErrorCode: 'suppressed',
          lastErrorAt: iso(),
        },
        'suppressed',
        { responseCode: 'suppressed' },
      )
    }
    const account = (
      await client.query(
        `SELECT id FROM hub_accounts WHERE lower(btrim(email)) = $1 LIMIT 1`,
        [destination.address_key],
      )
    ).rows[0]
    if (account) {
      const decision = await deliveryDecision(
        {
          accountId: account.id,
          category: item.category,
          payload: {},
        },
        new Date(),
      )
      if (!decision.allowed) {
        if (decision.retryAt) {
          const deferred = await updateExternal(item, {
            status: 'retry',
            availableAt: decision.retryAt,
            leaseUntil: null,
            lastErrorCode: 'recipient_rate_limit',
            lastErrorAt: iso(),
          })
          if (!deferred) return { status: 'stale_claim' }
          await addAttempt(item, 'deferred', {
            responseCode: 'recipient_rate_limit',
          })
          return { status: 'retry' }
        }
        return await finish(
          item,
          {
            status: 'suppressed',
            leaseUntil: null,
            lastErrorCode: 'suppressed',
            lastErrorAt: iso(),
          },
          'suppressed',
          { responseCode: 'suppressed' },
        )
      }
    }
  } finally {
    client.release()
  }
  if (!(await claimIsCurrent(item))) return { status: 'stale_claim' }
  const snapshot = (
    await pool.query(
      `SELECT title, html, plain, action_url, from_address, reply_to
         FROM mail_send_snapshots WHERE id = $1`,
      [item.snapshotId],
    )
  ).rows[0]
  if (!snapshot) {
    return finish(
      item,
      {
        status: 'failed',
        leaseUntil: null,
        lastErrorCode: 'snapshot_missing',
        lastErrorAt: iso(),
      },
      'rejected',
      { responseCode: 'snapshot_missing' },
    )
  }
  try {
    const result = await sendTemplatedEmail({
      to: destination.address,
      templateKey: item.category,
      data: {
        title: snapshot.title,
        html: snapshot.html,
        message: snapshot.plain,
        actionUrl: snapshot.action_url,
        actionLabel: 'Open YOUNGO Hub',
      },
      unsubscribeUrl: externalUnsubscribeUrl(
        item.destinationId,
        item.category,
        env,
      ),
      messageId: `<external-${item.id}@${messageDomain(env)}>`,
      from: snapshot.from_address,
      replyTo: snapshot.reply_to || '',
      env,
    })
    return finish(
      item,
      {
        status: 'sent',
        leaseUntil: null,
        providerMessageId: result.messageId,
        sentAt: iso(),
      },
      'accepted',
      { providerMessageId: result.messageId },
    )
  } catch (error) {
    const failure = deliveryFailure(error)
    failure.code = /^[A-Za-z0-9_.-]{1,80}$/.test(String(failure.code || ''))
      ? String(failure.code)
      : 'smtp_error'
    const exhausted = item.attempts >= 5
    const status = failure.permanent || exhausted ? 'failed' : 'retry'
    const delayMinutes = Math.min(2 ** Math.max(item.attempts - 1, 0), 120)
    return finish(
      item,
      {
        status,
        availableAt:
          status === 'retry'
            ? iso(Date.now() + delayMinutes * 60 * 1000)
            : iso(),
        leaseUntil: null,
        lastErrorCode: failure.code,
        lastErrorAt: iso(),
      },
      failure.permanent || exhausted ? 'rejected' : 'deferred',
      { responseCode: failure.code },
    )
  }
}

export async function requeueExpiredExternalLeases(now = new Date()) {
  const pool = getPool()
  if (!pool) return 0
  const { rowCount } = await pool.query(
    `UPDATE mail_external_outbox
        SET status = 'retry', available_at = $1, lease_until = NULL,
            last_error_code = 'lease_expired', last_error_at = $1
      WHERE status = 'sending' AND lease_until < $1`,
    [iso(now)],
  )
  return rowCount
}

export async function redactExpiredExternalAddresses(
  env = process.env,
  now = new Date(),
) {
  const pool = getPool()
  if (!pool) return 0
  const days = limit(env, 'MAIL_EXTERNAL_ADDRESS_RETENTION_DAYS', 365)
  const { rowCount } = await pool.query(
    `UPDATE mail_external_destinations AS destination
        SET address = '', address_redacted_at = $2::timestamptz
      WHERE destination.address_redacted_at IS NULL
        AND destination.created_at < $2::timestamptz - make_interval(days => $1::int)
        AND NOT EXISTS (
          SELECT 1 FROM mail_external_outbox item
           WHERE item.destination_id = destination.id
             AND item.status IN ('queued', 'retry', 'sending')
        )`,
    [days, iso(now)],
  )
  return rowCount
}

const REPORT_STATUS = {
  queued: 'queued',
  sending: 'sending',
  retry: 'retrying',
  sent: 'accepted',
  failed: 'failed',
  suppressed: 'suppressed',
  cancelled: 'cancelled',
}

export async function deliveryReport(account, draftId) {
  const pool = getPool()
  if (!pool) return null
  const draft = (
    await pool.query(
      `SELECT id, author_id, campaign_id, status, recipients
         FROM mail_drafts WHERE id = $1 AND author_id = $2`,
      [draftId, account.id],
    )
  ).rows[0]
  if (!draft) return null
  const snapshotId = draft.campaign_id
  if (!snapshotId || draft.status !== 'queued') {
    return {
      draftId: draft.id,
      snapshotId: null,
      counts: emptyCounts(),
      recipients: [],
    }
  }
  const { rows } = await pool.query(
    `SELECT kind, account_id, destination_id, NULL::text AS status,
            NULL::text AS error_code, NULL::text AS address,
            NULL::text AS name
       FROM mail_snapshot_recipients
      WHERE snapshot_id = $1`,
    [snapshotId],
  )
  const memberOutbox = (
    await pool.query(
      `SELECT account_id::text AS account_id, status, last_error_code
         FROM notification_outbox
        WHERE source_type = 'mail_draft'
          AND source_id = $1
          AND deduplication_key LIKE $2`,
      [String(draft.id), `mail-snapshot:${snapshotId}:%`],
    )
  ).rows
  const externalOutbox = (
    await pool.query(
      `SELECT destination_id::text AS destination_id, status, last_error_code
         FROM mail_external_outbox WHERE snapshot_id = $1`,
      [snapshotId],
    )
  ).rows
  const selected = new Set(
    (Array.isArray(draft.recipients) ? draft.recipients : []).map((person) =>
      String(person.id),
    ),
  )
  const recipients = []
  for (const row of rows) {
    if (row.kind === 'account') {
      const outcome = memberOutbox.find(
        (item) => item.account_id === String(row.account_id),
      )
      const person = (
        await pool.query('SELECT name, email FROM hub_accounts WHERE id = $1', [
          row.account_id,
        ])
      ).rows[0]
      const chosen = selected.has(String(row.account_id))
      recipients.push({
        kind: chosen ? 'person' : 'address',
        ...(chosen ? { name: person?.name || 'Member' } : {}),
        email: person?.email || '',
        status: REPORT_STATUS[outcome?.status] || 'queued',
        errorCode: safeError(outcome?.last_error_code),
      })
    } else {
      const outcome = externalOutbox.find(
        (item) => item.destination_id === String(row.destination_id),
      )
      const address = (
        await pool.query(
          'SELECT address FROM mail_external_destinations WHERE id = $1',
          [row.destination_id],
        )
      ).rows[0]
      recipients.push({
        kind: 'address',
        email: address?.address || '',
        status: REPORT_STATUS[outcome?.status] || 'queued',
        errorCode: safeError(outcome?.last_error_code),
      })
    }
  }
  return {
    draftId: draft.id,
    snapshotId,
    counts: countOutcomes(recipients),
    recipients,
  }
}

function safeError(code) {
  const value = String(code || '')
  if (!value || /[\r\n@]/.test(value)) return null
  return value.slice(0, 80)
}

function emptyCounts() {
  return {
    queued: 0,
    sending: 0,
    retrying: 0,
    accepted: 0,
    failed: 0,
    suppressed: 0,
    cancelled: 0,
  }
}

function countOutcomes(recipients) {
  const counts = emptyCounts()
  for (const recipient of recipients) {
    if (Object.hasOwn(counts, recipient.status)) counts[recipient.status] += 1
  }
  return counts
}

export function newSnapshotId() {
  return randomUUID()
}
