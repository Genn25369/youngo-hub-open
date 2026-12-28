import {
  canonicalMailbox,
  MAIL_RECIPIENT_LIMIT,
} from '../../shared/mailAddress.js'
import { emailPlainText, sanitizeEmailHtml } from '../../shared/emailHtml.js'
import { WORKING_GROUP_SLUGS } from '../../shared/workingGroups.js'
import { assertMailScope, mailReach } from '../../shared/mailDesk.js'
import { recordAudit } from './audit.js'
import { externalMailEnabled } from './config.js'
import { getPool } from './db.js'
import { getAccessProfile, hasCapability } from './access.js'
import { plannedMandateActions } from './mandateRoster.js'
import {
  enqueueNotification,
  listEligibleNotificationAccountIds,
} from './notifications/store.js'
import { renderEmailTemplate } from './notifications/templates.js'
import {
  deliveryReport,
  externalAddressBlocked,
  newSnapshotId,
  reviewContextHash,
  senderConfig,
  upsertDestination,
} from './mailExternal.js'

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

export async function hasOperationalLiaison(accountId) {
  const pool = getPool()
  if (!pool) return false
  const { rowCount } = await pool.query(
    `SELECT 1
       FROM account_assignments a
       JOIN platform_bodies b ON b.id = a.scope_id
      WHERE a.account_id = $1
        AND a.status = 'active'
        AND a.scope_type = 'body'
        AND a.role IN ('liaison', 'contact', 'contact_point')
        AND b.kind = 'operational_team'
        AND a.starts_at <= now()
        AND (a.ends_at IS NULL OR a.ends_at > now())
      LIMIT 1`,
    [accountId],
  )
  return rowCount > 0
}

export async function reachForAccount(account) {
  const access = await getAccessProfile(account)
  const plan = plannedMandateActions(account)
  const operationalLiaison = await hasOperationalLiaison(account.id)
  const reach = mailReach({
    role: account.role,
    claims: plan.claims || [],
    wgAssignments: access.wgAssignments || [],
    operationalLiaison,
    externalSend: hasCapability(access, 'mail.external.send'),
  })
  return {
    ...reach,
    externalSendEnabled: externalMailEnabled(),
  }
}

function cleanDraft(body) {
  const title = String(body?.title || '')
    .trim()
    .slice(0, 160)
  const html = sanitizeEmailHtml(body?.html || body?.message || '')
  const plain = emailPlainText(html).slice(0, 4000)
  const actionUrl =
    String(body?.actionUrl || '')
      .trim()
      .slice(0, 500) || null
  if (title.length < 4) throw fail('validation', 'Give the mail a title.')
  if (plain.length < 12)
    throw fail('validation', 'Write the message before saving.')
  if (actionUrl && !/^https:\/\//i.test(actionUrl))
    throw fail('validation', 'A link must start with https://')
  return { title, message: html, plain, actionUrl }
}

function jsonList(value) {
  if (Array.isArray(value)) return value
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return []
}

function publicDraft(row) {
  if (!row) return null
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    actionUrl: row.action_url,
    scopeType: row.scope_type,
    wgSlug: row.wg_slug,
    recipients: jsonList(row.recipients),
    externalRecipients: jsonList(row.external_recipients),
    revision: Number(row.revision || 1),
    status: row.status,
    recipientCount: row.recipient_count,
    snapshotId: row.status === 'queued' ? row.campaign_id : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    queuedAt: row.queued_at,
  }
}

const ACTIVE_MEMBER = `
  a.email_verified_at IS NOT NULL
  AND a.hub_access_status = 'active'
  AND a.membership_status NOT IN ('expired', 'terminated', 'rejected')
  AND x.account_id IS NULL
`

async function peopleInReach(
  reach,
  { query = '', ids = [], client = null } = {},
) {
  const pool = client || getPool()
  if (!pool) return []
  const like = `%${String(query)
    .replace(/[%_\\]/g, '')
    .trim()}%`
  if (ids.length) {
    const { rows } = await pool.query(
      `SELECT a.id::text AS id, a.name, a.email
         FROM hub_accounts a
         LEFT JOIN email_suppressions x ON x.account_id = a.id
        WHERE a.id = ANY($1::uuid[])
          AND ${ACTIVE_MEMBER}
          AND (
            $2::boolean
            OR EXISTS (
              SELECT 1 FROM wg_workspace_progress p
               WHERE p.account_id = a.id
                 AND p.status = 'active'
                 AND p.wg_slug = ANY($3::text[])
            )
          )`,
      [ids, reach.everyone, reach.wgSlugs],
    )
    return rows
  }
  if (like === '%%') return []
  if (reach.everyone) {
    const { rows } = await pool.query(
      `SELECT a.id::text AS id, a.name, a.email
         FROM hub_accounts a
         LEFT JOIN email_suppressions x ON x.account_id = a.id
        WHERE ${ACTIVE_MEMBER}
          AND (a.name ILIKE $1 OR a.email ILIKE $1)
        ORDER BY a.name
        LIMIT 20`,
      [like],
    )
    return rows
  }
  if (!reach.wgSlugs.length) return []
  const { rows } = await pool.query(
    `SELECT DISTINCT a.id::text AS id, a.name, a.email
       FROM hub_accounts a
       JOIN wg_workspace_progress p ON p.account_id = a.id
       LEFT JOIN email_suppressions x ON x.account_id = a.id
      WHERE p.status = 'active'
        AND p.wg_slug = ANY($2::text[])
        AND ${ACTIVE_MEMBER}
        AND (a.name ILIKE $1 OR a.email ILIKE $1)
      ORDER BY a.name
      LIMIT 20`,
    [like, reach.wgSlugs],
  )
  return rows
}

async function recipients(scope, reach) {
  if (scope.type === 'individual') {
    const people = await peopleInReach(reach, { ids: scope.accountIds })
    if (people.length !== scope.accountIds.length) {
      throw fail(
        'scope_forbidden',
        'One or more people are outside this mandate.',
      )
    }
    return people.map((person) => person.id)
  }
  if (scope.type === 'constituency') {
    return listEligibleNotificationAccountIds({
      category: 'announcement',
      scope: { type: 'all_active', ids: [] },
    })
  }
  const pool = getPool()
  if (!pool) return []
  const { rows } = await pool.query(
    `SELECT a.id
       FROM hub_accounts a
       JOIN wg_workspace_progress p ON p.account_id = a.id
       LEFT JOIN email_suppressions x ON x.account_id = a.id
      WHERE p.wg_slug = $1
        AND p.status = 'active'
        AND a.email_verified_at IS NOT NULL
        AND a.hub_access_status = 'active'
        AND a.membership_status NOT IN ('expired', 'terminated', 'rejected')
        AND x.account_id IS NULL`,
    [scope.wgSlug],
  )
  return rows.map((row) => String(row.id))
}

function selectedAddressKeys(people) {
  const keys = new Set()
  for (const person of people) {
    const key = canonicalMailbox(person.email)
    if (key) keys.add(key)
  }
  return keys
}

function assertCombinedCap(people, externalEmails) {
  const known = selectedAddressKeys(people)
  const extras = (externalEmails || []).filter((key) => !known.has(key))
  if (people.length + extras.length > MAIL_RECIPIENT_LIMIT) {
    throw fail(
      'validation',
      'Choose at most 20 recipients, including addresses and people from the directory.',
    )
  }
}

async function resolveAudience(reach, scope, client = null) {
  const category = scope.type === 'constituency' ? 'announcement' : 'group_mail'
  if (scope.type !== 'individual') {
    const ids = await recipients(scope, reach)
    return {
      category,
      permitted: ids.map((accountId) => ({
        kind: 'account',
        accountId,
        typed: false,
      })),
      excluded: 0,
      externalKeys: [],
    }
  }
  const db = client || getPool()
  const people = scope.accountIds.length
    ? await peopleInReach(reach, { ids: scope.accountIds, client })
    : []
  if (people.length !== scope.accountIds.length) {
    throw fail(
      'scope_forbidden',
      'One or more people are outside this mandate.',
    )
  }
  assertCombinedCap(people, scope.externalEmails)
  const known = selectedAddressKeys(people)
  const permitted = people.map((person) => ({
    kind: 'account',
    accountId: person.id,
    name: person.name,
    email: canonicalMailbox(person.email) || person.email,
    typed: false,
  }))
  let excluded = 0
  for (const key of scope.externalEmails || []) {
    if (known.has(key)) continue
    const match = (
      await db.query(
        'SELECT id FROM hub_accounts WHERE lower(btrim(email)) = $1 LIMIT 1',
        [key],
      )
    ).rows[0]
    if (match) {
      const allowed = await peopleInReach(reach, { ids: [match.id], client })
      if (!allowed.length) {
        excluded += 1
        continue
      }
      if (!permitted.some((item) => item.accountId === allowed[0].id)) {
        permitted.push({
          kind: 'account',
          accountId: allowed[0].id,
          email: key,
          typed: true,
        })
      }
      continue
    }
    if (await externalAddressBlocked(db, key, category)) {
      excluded += 1
      continue
    }
    permitted.push({ kind: 'external', addressKey: key, typed: true })
  }
  return { category, permitted, excluded, externalKeys: scope.externalEmails }
}

function contextInput(draft, scope, audience) {
  const sender = senderConfig()
  return {
    revision: Number(draft.revision || 1),
    title: draft.title,
    message: draft.message,
    actionUrl: draft.action_url,
    scopeType: scope.type,
    wgSlug: scope.wgSlug,
    accountIds: scope.accountIds || [],
    external: scope.externalEmails || [],
    permitted: audience.permitted,
    excluded: audience.excluded,
    from: sender.from,
    replyTo: sender.replyTo,
    externalSendEnabled: externalMailEnabled(),
  }
}

function scopeFromDraft(reach, draft) {
  return assertMailScope(
    reach,
    {
      type: draft.scope_type,
      wgSlug: draft.wg_slug,
      accountIds: jsonList(draft.recipients).map((person) => person.id),
      externalEmails: jsonList(draft.external_recipients),
    },
    WORKING_GROUP_SLUGS,
  )
}

function reviewDestinations(audience, scope) {
  if (scope.type !== 'individual') return []
  return audience.permitted.map((item) =>
    item.kind === 'external' || item.typed
      ? { kind: 'address', email: item.addressKey || item.email }
      : { kind: 'person', name: item.name, email: item.email },
  )
}

async function withTransaction(work) {
  const pool = getPool()
  if (!pool)
    throw fail('mail_unavailable', 'Mail drafts need the Hub database.')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      /* The transaction is already closed. */
    }
    throw error
  } finally {
    client.release()
  }
}

export async function listMailDrafts(accountId) {
  const pool = getPool()
  if (!pool)
    throw fail('mail_unavailable', 'Mail drafts need the Hub database.')
  const { rows } = await pool.query(
    `SELECT * FROM mail_drafts
      WHERE author_id = $1 AND status <> 'discarded'
      ORDER BY updated_at DESC
      LIMIT 40`,
    [accountId],
  )
  return rows.map(publicDraft)
}

export async function saveMailDraft(account, body, id = null) {
  const pool = getPool()
  if (!pool)
    throw fail('mail_unavailable', 'Mail drafts need the Hub database.')
  const reach = await reachForAccount(account)
  if (!reach.canDraft)
    throw fail('not_eligible', 'This account cannot draft Hub mail.')
  const text = cleanDraft(body)
  const scope = assertMailScope(reach, body?.scope, WORKING_GROUP_SLUGS)
  const people =
    scope.type === 'individual'
      ? await peopleInReach(reach, { ids: scope.accountIds })
      : []
  if (
    scope.type === 'individual' &&
    people.length !== scope.accountIds.length
  ) {
    throw fail(
      'scope_forbidden',
      'One or more people are outside this mandate.',
    )
  }
  if (scope.type === 'individual')
    assertCombinedCap(people, scope.externalEmails)
  const external = JSON.stringify(scope.externalEmails || [])
  if (id) {
    const { rows } = await pool.query(
      `UPDATE mail_drafts
          SET title = $3, message = $4, action_url = $5,
              scope_type = $6, wg_slug = $7, recipients = $8::jsonb,
              external_recipients = $9::jsonb, revision = revision + 1,
              updated_at = now()
        WHERE id = $1 AND author_id = $2 AND status = 'draft'
        RETURNING *`,
      [
        id,
        account.id,
        text.title,
        text.message,
        text.actionUrl,
        scope.type,
        scope.wgSlug,
        JSON.stringify(people),
        external,
      ],
    )
    if (!rows[0]) throw fail('not_found', 'That draft is no longer editable.')
    return publicDraft(rows[0])
  }
  const { rows } = await pool.query(
    `INSERT INTO mail_drafts(
       author_id, title, message, action_url, scope_type, wg_slug, recipients,
       external_recipients
     ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb)
     RETURNING *`,
    [
      account.id,
      text.title,
      text.message,
      text.actionUrl,
      scope.type,
      scope.wgSlug,
      JSON.stringify(people),
      external,
    ],
  )
  return publicDraft(rows[0])
}

export async function renderMailPreview(account, body) {
  const reach = await reachForAccount(account)
  if (!reach.canDraft)
    throw fail('not_eligible', 'This account cannot draft Hub mail.')
  const text = cleanDraft({ ...body, title: body?.title || 'Preview title' })
  return renderEmailTemplate('group_mail', {
    title: text.title,
    html: text.message,
    message: text.plain,
    actionUrl: text.actionUrl,
    actionLabel: 'Open YOUNGO Hub',
  })
}

export async function previewMailDraft(account, scopeInput) {
  const reach = await reachForAccount(account)
  if (!reach.canDraft)
    throw fail('not_eligible', 'This account cannot draft Hub mail.')
  const scope = assertMailScope(reach, scopeInput, WORKING_GROUP_SLUGS)
  const audience = await resolveAudience(reach, scope)
  return {
    count: audience.permitted.length,
    excluded: audience.excluded,
    scope,
  }
}

export async function searchMailPeople(account, query) {
  const reach = await reachForAccount(account)
  if (!reach.canDraft)
    throw fail('not_eligible', 'This account cannot draft Hub mail.')
  const people = await peopleInReach(reach, { query })
  return people.map((person) => ({
    id: person.id,
    name: person.name,
    email: person.email,
  }))
}

async function loadOwnedDraft(account, id, client = null) {
  const db = client || getPool()
  const { rows } = await db.query(
    `SELECT * FROM mail_drafts WHERE id = $1 AND author_id = $2${
      client ? ' FOR UPDATE' : ''
    }`,
    [id, account.id],
  )
  return rows[0] || null
}

export async function reviewMailDraft(account, id) {
  const pool = getPool()
  if (!pool)
    throw fail('mail_unavailable', 'Mail drafts need the Hub database.')
  const draft = await loadOwnedDraft(account, id)
  if (!draft) throw fail('not_found', 'Draft not found.')
  if (draft.status !== 'draft')
    throw fail('not_editable', 'This draft has already been queued.')
  const reach = await reachForAccount(account)
  const scope = scopeFromDraft(reach, draft)
  const audience = await resolveAudience(reach, scope)
  const input = contextInput(draft, scope, audience)
  const externalCount = audience.permitted.filter(
    (item) => item.kind === 'external',
  ).length
  const { rows } = await pool.query(
    `INSERT INTO mail_draft_reviews(
       draft_id, author_id, revision, context_hash, expires_at
     ) VALUES ($1,$2,$3,$4, now() + interval '1 day')
     RETURNING id, expires_at`,
    [draft.id, account.id, input.revision, reviewContextHash(input)],
  )
  const rendered = await renderEmailTemplate(audience.category, {
    title: draft.title,
    html: sanitizeEmailHtml(draft.message),
    message: emailPlainText(draft.message).slice(0, 4000),
    actionUrl: draft.action_url,
    actionLabel: 'Open YOUNGO Hub',
  })
  return {
    reviewId: rows[0].id,
    revision: input.revision,
    expiresAt: rows[0].expires_at,
    subject: rendered.subject,
    html: rendered.html,
    from: input.from || null,
    replyTo: input.replyTo || null,
    scopeType: scope.type,
    wgSlug: scope.wgSlug,
    count: audience.permitted.length,
    excluded: audience.excluded,
    destinations: reviewDestinations(audience, scope),
    externalSendEnabled: input.externalSendEnabled,
    externalBlocked: externalCount > 0 && !input.externalSendEnabled,
  }
}

export async function queueMailDraft(account, id, reviewId) {
  if (!reviewId)
    throw fail('validation', 'Review this draft before queueing it.')
  return withTransaction(async (client) => {
    const draft = await loadOwnedDraft(account, id, client)
    if (!draft) throw fail('not_found', 'Draft not found.')
    if (draft.status === 'queued') return publicDraft(draft)
    if (draft.status !== 'draft')
      throw fail('not_editable', 'This draft has already been queued.')
    const reach = await reachForAccount(account)
    const scope = scopeFromDraft(reach, draft)
    const audience = await resolveAudience(reach, scope, client)
    if (scope.type === 'individual' && !audience.permitted.length) {
      throw fail(
        'validation',
        'Choose at least one recipient who can receive this mail.',
      )
    }
    const externalCount = audience.permitted.filter(
      (item) => item.kind === 'external',
    ).length
    if (externalCount && !externalMailEnabled()) {
      throw fail(
        'external_disabled',
        'External sending is switched off. Member mail is unchanged.',
      )
    }
    const review = (
      await client.query(
        `SELECT * FROM mail_draft_reviews
          WHERE id = $1 AND draft_id = $2 AND author_id = $3
          FOR UPDATE`,
        [reviewId, draft.id, account.id],
      )
    ).rows[0]
    const input = contextInput(draft, scope, audience)
    if (
      !review ||
      review.consumed_at ||
      new Date(review.expires_at).getTime() <= Date.now() ||
      Number(review.revision) !== input.revision ||
      review.context_hash !== reviewContextHash(input)
    ) {
      throw fail(
        'stale_review',
        'This review is out of date. Review the saved draft again.',
      )
    }
    const snapshotId = newSnapshotId()
    const plain = emailPlainText(draft.message).slice(0, 4000)
    const html = sanitizeEmailHtml(draft.message)
    await client.query(
      `INSERT INTO mail_send_snapshots(
         id, draft_id, revision, author_id, title, html, plain, action_url,
         from_address, reply_to, scope_type, wg_slug, category
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        snapshotId,
        draft.id,
        input.revision,
        account.id,
        draft.title,
        html,
        plain,
        draft.action_url,
        input.from,
        input.replyTo || null,
        scope.type,
        scope.wgSlug,
        audience.category,
      ],
    )
    let queued = 0
    for (const item of audience.permitted) {
      if (item.kind === 'account') {
        const deduplicationKey = `mail-snapshot:${snapshotId}:account:${item.accountId}`
        await client.query(
          `INSERT INTO mail_snapshot_recipients(
             snapshot_id, kind, account_id, deduplication_key
           ) VALUES ($1,'account',$2,$3)`,
          [snapshotId, item.accountId, deduplicationKey],
        )
        const result = await enqueueNotification({
          accountId: item.accountId,
          category: audience.category,
          templateKey: audience.category,
          sourceType: 'mail_draft',
          sourceId: draft.id,
          deduplicationKey,
          payload: {
            title: draft.title,
            message: plain,
            html,
            actionUrl: draft.action_url,
            actionLabel: 'Open YOUNGO Hub',
          },
          client,
        })
        if (result.created) queued += 1
      } else {
        const destinationId = await upsertDestination(client, item.addressKey)
        const deduplicationKey = `mail-snapshot:${snapshotId}:external:${destinationId}`
        await client.query(
          `INSERT INTO mail_snapshot_recipients(
             snapshot_id, kind, destination_id, deduplication_key
           ) VALUES ($1,'external',$2,$3)`,
          [snapshotId, destinationId, deduplicationKey],
        )
        const inserted = await client.query(
          `INSERT INTO mail_external_outbox(
             destination_id, snapshot_id, draft_id, author_id, category,
             deduplication_key
           ) VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (deduplication_key) DO NOTHING
           RETURNING id`,
          [
            destinationId,
            snapshotId,
            draft.id,
            account.id,
            audience.category,
            deduplicationKey,
          ],
        )
        if (inserted.rowCount) queued += 1
      }
    }
    const { rows } = await client.query(
      `UPDATE mail_drafts
          SET status = 'queued', campaign_id = $3, recipient_count = $4,
              queued_at = now(), updated_at = now()
        WHERE id = $1 AND author_id = $2 AND status = 'draft'
        RETURNING *`,
      [draft.id, account.id, snapshotId, queued],
    )
    await client.query(
      'UPDATE mail_draft_reviews SET consumed_at = now() WHERE id = $1',
      [review.id],
    )
    await recordAudit({
      actorId: account.id,
      action: 'mail.draft_queued',
      targetType: 'mail_draft',
      targetId: draft.id,
      after: {
        snapshotId,
        revision: input.revision,
        category: audience.category,
        queued,
        excluded: audience.excluded,
        external: externalCount,
      },
      client,
    })
    return publicDraft(rows[0])
  })
}

export async function mailDeliveryReport(account, id) {
  const report = await deliveryReport(account, id)
  if (!report) throw fail('not_found', 'Draft not found.')
  return report
}

export async function discardMailDraft(account, id) {
  const pool = getPool()
  if (!pool)
    throw fail('mail_unavailable', 'Mail drafts need the Hub database.')
  const { rows } = await pool.query(
    `UPDATE mail_drafts
        SET status = 'discarded', updated_at = now()
      WHERE id = $1 AND author_id = $2 AND status = 'draft'
      RETURNING id`,
    [id, account.id],
  )
  if (!rows[0]) throw fail('not_found', 'That draft is no longer editable.')
  return { ok: true }
}
