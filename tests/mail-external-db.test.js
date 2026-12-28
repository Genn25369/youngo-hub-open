import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import net from 'node:net'
import { testDatabaseUrl } from '../scripts/ci/runtime.mjs'
import { createSession, findAccountById } from '../server/lib/accounts.js'
import { getPool } from '../server/lib/db.js'
import {
  listMailDrafts,
  previewMailDraft,
  queueMailDraft,
  reviewMailDraft,
  saveMailDraft,
} from '../server/lib/mailDrafts.js'
import {
  claimDueExternal,
  deliveryReport,
  externalAddressBlocked,
  processExternalMail,
  redactExpiredExternalAddresses,
  requeueExpiredExternalLeases,
  startOfUtcDay,
  upsertDestination,
} from '../server/lib/mailExternal.js'
import { createExternalUnsubscribeToken } from '../server/lib/notifications/unsubscribe.js'
import { resetEmailTransportForTests } from '../server/lib/notifications/transport.js'
import { createApp } from '../server/app.js'
import { SESSION_COOKIE } from '../server/lib/security.js'

const skip = !process.env.TEST_DATABASE_URL && 'TEST_DATABASE_URL is not set'
const accountIds = []
const addressKeys = []
let pool
let server
let origin
let admin
let otherAdmin
let contact
let member
const previousEnv = {}
const ENV_KEYS = [
  'MAIL_EXTERNAL_SEND_ENABLED',
  'EMAIL_FROM',
  'EMAIL_REPLY_TO',
  'EMAIL_WEBHOOK_SECRET',
  'EMAIL_ENABLED',
  'APP_ORIGIN',
  'EMAIL_UNSUBSCRIBE_SECRET',
  'EMAIL_RECIPIENT_ALLOWLIST',
]

function rememberEnv() {
  for (const key of ENV_KEYS) previousEnv[key] = process.env[key]
}

function restoreEnv() {
  for (const key of ENV_KEYS) {
    if (previousEnv[key] === undefined) delete process.env[key]
    else process.env[key] = previousEnv[key]
  }
}

function useMailEnv(overrides = {}) {
  process.env.MAIL_EXTERNAL_SEND_ENABLED = 'true'
  process.env.EMAIL_FROM = 'hub@example.invalid'
  process.env.EMAIL_REPLY_TO = 'reply@example.invalid'
  process.env.EMAIL_WEBHOOK_SECRET = 'synthetic-webhook-secret'
  process.env.EMAIL_UNSUBSCRIBE_SECRET = 'synthetic-unsubscribe-secret'
  process.env.APP_ORIGIN = 'http://127.0.0.1:9'
  process.env.EMAIL_ENABLED = 'true'
  delete process.env.EMAIL_RECIPIENT_ALLOWLIST
  Object.assign(process.env, overrides)
}

async function insertAccount({
  role = 'member',
  email,
  name,
  verified = true,
  access = 'active',
  membership = 'active',
}) {
  const id = randomUUID()
  accountIds.push(id)
  await pool.query(
    `INSERT INTO hub_accounts(
       id, email, password_hash, password_salt, name, entity_type,
       membership_track, country, membership_policy_version, role,
       member_status, hub_access_status, membership_status,
       constituency_work_status, email_verified_at
     ) VALUES (
       $1,$2,'unused','unused',$3,'individual','constituency_work','Kenya',
       'test',$4,'verified',$5,$6,'active',$7
     )`,
    [
      id,
      email,
      name,
      role,
      access,
      membership,
      verified ? new Date().toISOString() : null,
    ],
  )
  return findAccountById(id)
}

function draftBody(title, scope) {
  return {
    title,
    html: '<p>Synthetic message for the external mail test.</p>',
    scope,
  }
}

async function cookieFor(accountId) {
  const session = await createSession(accountId)
  assert.ok(session?.token)
  return `${SESSION_COOKIE}=${encodeURIComponent(session.token)}`
}

async function listen() {
  const app = createApp({ env: { ...process.env, NODE_ENV: 'test' } })
  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  origin = `http://127.0.0.1:${server.address().port}`
}

async function post(path, { cookie, body, headers = {} } = {}) {
  const response = await fetch(`${origin}${path}`, {
    method: 'POST',
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const data = await response.json().catch(() => ({}))
  return { status: response.status, data }
}

function smtpSink(rcptCode = 250) {
  const messages = []
  const capture = net.createServer((socket) => {
    let buffer = ''
    let mode = 'command'
    socket.write('220 localhost ESMTP ready\r\n')
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      while (buffer.length) {
        if (mode === 'data') {
          const end = buffer.indexOf('\r\n.\r\n')
          if (end < 0) return
          messages.push(buffer.slice(0, end))
          buffer = buffer.slice(end + 5)
          mode = 'command'
          socket.write('250 accepted\r\n')
          continue
        }
        const end = buffer.indexOf('\r\n')
        if (end < 0) return
        const line = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const upper = line.toUpperCase()
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-localhost\r\n250 SMTPUTF8\r\n')
        } else if (upper.startsWith('RCPT TO')) {
          socket.write(`${rcptCode} ${rcptCode === 250 ? 'ok' : 'denied'}\r\n`)
        } else if (upper === 'DATA') {
          mode = 'data'
          socket.write('354 go\r\n')
        } else if (upper === 'QUIT') {
          socket.write('221 bye\r\n')
          socket.end()
        } else socket.write('250 ok\r\n')
      }
    })
  })
  return new Promise((resolve, reject) => {
    capture.once('error', reject)
    capture.listen(0, '127.0.0.1', () => {
      resolve({
        port: capture.address().port,
        messages,
        close: () => new Promise((done) => capture.close(done)),
      })
    })
  })
}

function watchLogs() {
  const methods = ['log', 'info', 'warn', 'error']
  const original = Object.fromEntries(
    methods.map((method) => [method, console[method]]),
  )
  const lines = []
  for (const method of methods) {
    console[method] = (...args) => {
      lines.push(args.map((item) => String(item)).join(' '))
    }
  }
  return {
    lines,
    restore() {
      Object.assign(console, original)
    },
  }
}

async function applyExternalMigration() {
  const drafts = await pool.query(
    `SELECT to_regclass('public.mail_drafts') AS name`,
  )
  if (!drafts.rows[0].name) {
    throw new Error(
      'mail_drafts is missing. Migrate TEST_DATABASE_URL before this test.',
    )
  }
  const ready = await pool.query(
    `SELECT to_regclass('public.mail_external_destinations') AS name`,
  )
  if (ready.rows[0].name) return
  const sql = readFileSync(
    new URL('../migrations/050_mail_external_recipients.sql', import.meta.url),
    'utf8',
  )
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         name text PRIMARY KEY,
         applied_at timestamptz NOT NULL DEFAULT now()
       )`,
    )
    await client.query(sql)
    await client.query(
      `INSERT INTO schema_migrations(name)
       VALUES('050_mail_external_recipients.sql')
       ON CONFLICT DO NOTHING`,
    )
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

async function parkOtherMail(keepId) {
  const parked = (
    await pool.query(
      `SELECT id, available_at FROM mail_external_outbox
        WHERE status IN ('queued', 'retry') AND id <> $1`,
      [keepId],
    )
  ).rows
  if (parked.length) {
    await pool.query(
      `UPDATE mail_external_outbox
          SET available_at = now() + interval '2 days'
        WHERE id = ANY($1::uuid[])`,
      [parked.map((row) => row.id)],
    )
  }
  return parked
}

async function restoreParked(parked) {
  for (const row of parked) {
    await pool.query(
      'UPDATE mail_external_outbox SET available_at = $2 WHERE id = $1',
      [row.id, row.available_at],
    )
  }
}

before(async () => {
  if (!process.env.TEST_DATABASE_URL) return
  process.env.DATABASE_URL = testDatabaseUrl()
  rememberEnv()
  useMailEnv()
  pool = getPool()
  await applyExternalMigration()
  admin = await insertAccount({
    role: 'admin',
    email: `admin-${randomUUID()}@example.invalid`,
    name: 'Synthetic external admin',
  })
  otherAdmin = await insertAccount({
    role: 'admin',
    email: `other-${randomUUID()}@example.invalid`,
    name: 'Synthetic other admin',
  })
  contact = await insertAccount({
    role: 'member',
    email: `contact-${randomUUID()}@example.invalid`,
    name: 'Synthetic external contact',
  })
  await pool.query(
    `INSERT INTO account_assignments(account_id, scope_type, scope_id, role, status)
     VALUES($1, 'working_group', 'finance', 'contact', 'active')`,
    [contact.id],
  )
  member = await insertAccount({
    role: 'member',
    email: `member-${randomUUID()}@example.invalid`,
    name: `Synthetic Named Member ${randomUUID()}`,
  })
  await listen()
})

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  if (!pool) return
  await pool.query(
    'DROP TRIGGER IF EXISTS mail_external_outbox_fail_test ON mail_external_outbox',
  )
  await pool.query('DROP FUNCTION IF EXISTS mail_external_outbox_fail_test()')
  if (accountIds.length) {
    await pool.query(
      `DELETE FROM mail_external_delivery_attempts
        WHERE outbox_id IN (
          SELECT id FROM mail_external_outbox WHERE author_id = ANY($1::uuid[])
        )`,
      [accountIds],
    )
    await pool.query(
      'DELETE FROM mail_external_outbox WHERE author_id = ANY($1::uuid[])',
      [accountIds],
    )
    await pool.query(
      `DELETE FROM mail_snapshot_recipients
        WHERE snapshot_id IN (
          SELECT id FROM mail_send_snapshots WHERE author_id = ANY($1::uuid[])
        )`,
      [accountIds],
    )
    await pool.query(
      'DELETE FROM mail_send_snapshots WHERE author_id = ANY($1::uuid[])',
      [accountIds],
    )
    await pool.query(
      'DELETE FROM mail_draft_reviews WHERE author_id = ANY($1::uuid[])',
      [accountIds],
    )
    await pool.query(
      `DELETE FROM notification_outbox
        WHERE account_id = ANY($1::uuid[])
           OR (source_type = 'mail_draft' AND source_id IN (
             SELECT id::text FROM mail_drafts WHERE author_id = ANY($1::uuid[])
           ))`,
      [accountIds],
    )
    await pool.query(
      'DELETE FROM mail_drafts WHERE author_id = ANY($1::uuid[])',
      [accountIds],
    )
    await pool.query(
      'DELETE FROM email_suppressions WHERE account_id = ANY($1::uuid[])',
      [accountIds],
    )
    await pool.query(
      'DELETE FROM governance_audit WHERE actor_id = ANY($1::uuid[])',
      [accountIds],
    )
    await pool.query(
      'DELETE FROM hub_sessions WHERE account_id = ANY($1::uuid[])',
      [accountIds],
    )
    await pool.query(
      'DELETE FROM account_assignments WHERE account_id = ANY($1::uuid[])',
      [accountIds],
    )
  }
  if (addressKeys.length) {
    await pool.query(
      'DELETE FROM mail_external_suppressions WHERE address_key = ANY($1::text[])',
      [addressKeys],
    )
    await pool.query(
      'DELETE FROM mail_external_destinations WHERE address_key = ANY($1::text[])',
      [addressKeys],
    )
  }
  if (accountIds.length) {
    await pool.query('DELETE FROM hub_accounts WHERE id = ANY($1::uuid[])', [
      accountIds,
    ])
  }
  restoreEnv()
  await pool.end()
})

test('old drafts and notification rows stay readable', { skip }, async () => {
  const legacyKey = `mail-draft:legacy:${randomUUID()}`
  const inserted = await pool.query(
    `INSERT INTO mail_drafts(author_id, title, message, scope_type, wg_slug)
     VALUES($1, 'Legacy synthetic draft', '<p>Legacy synthetic body.</p>',
            'working_group', 'finance')
     RETURNING id`,
    [admin.id],
  )
  await pool.query(
    `INSERT INTO notification_outbox(
       account_id, category, template_key, deduplication_key
     ) VALUES($1, 'group_mail', 'group_mail', $2)`,
    [member.id, legacyKey],
  )
  const drafts = await listMailDrafts(admin.id)
  const legacy = drafts.find((draft) => draft.id === inserted.rows[0].id)
  assert.equal(legacy.revision, 1)
  assert.deepEqual(legacy.externalRecipients, [])
  const kept = await pool.query(
    'SELECT deduplication_key FROM notification_outbox WHERE deduplication_key = $1',
    [legacyKey],
  )
  assert.equal(kept.rows[0].deduplication_key, legacyKey)
  await pool.query(
    'DELETE FROM notification_outbox WHERE deduplication_key = $1',
    [legacyKey],
  )
})

test(
  'a contact cannot name an external address and another author cannot read it',
  { skip },
  async () => {
    const address = `forged-${randomUUID()}@example.invalid`
    addressKeys.push(address)
    const contactCookie = await cookieFor(contact.id)
    const denied = await post('/api/member/mail/drafts', {
      cookie: contactCookie,
      body: draftBody('Synthetic forged external', {
        type: 'individual',
        externalEmails: [address],
      }),
    })
    assert.equal(denied.status, 403)
    assert.equal(denied.data.error.code, 'scope_forbidden')
    const adminCookie = await cookieFor(admin.id)
    const created = await post('/api/member/mail/drafts', {
      cookie: adminCookie,
      body: draftBody('Synthetic owned external', {
        type: 'individual',
        externalEmails: [address],
      }),
    })
    assert.equal(created.status, 201)
    assert.deepEqual(created.data.externalRecipients, [address])
    const otherCookie = await cookieFor(otherAdmin.id)
    const hidden = await fetch(
      `${origin}/api/member/mail/drafts/${created.data.id}/delivery`,
      { headers: { cookie: otherCookie } },
    )
    assert.equal(hidden.status, 404)
    const listed = await fetch(`${origin}/api/member/mail/drafts`, {
      headers: { cookie: otherCookie },
    })
    const body = await listed.json()
    assert.equal(JSON.stringify(body).includes(address), false)
  },
)

test(
  'mixed queue commits together, replays, and rolls back',
  { skip },
  async () => {
    const address = `queue-${randomUUID()}@example.invalid`
    addressKeys.push(address)
    useMailEnv()
    const saved = await saveMailDraft(
      admin,
      draftBody('Synthetic mixed queue', {
        type: 'individual',
        accountIds: [member.id],
        externalEmails: [address, member.email.toUpperCase()],
      }),
    )
    assert.equal(saved.externalRecipients.includes(address), true)
    const review = await reviewMailDraft(admin, saved.id)
    assert.equal(review.count, 2)
    assert.equal(
      review.destinations.some(
        (item) => item.kind === 'person' && item.name === member.name,
      ),
      true,
    )
    const [first, second] = await Promise.all([
      queueMailDraft(admin, saved.id, review.reviewId),
      queueMailDraft(admin, saved.id, review.reviewId),
    ])
    assert.equal(first.status, 'queued')
    assert.equal(second.status, 'queued')
    assert.equal(first.snapshotId, second.snapshotId)
    const snapshots = await pool.query(
      'SELECT count(*)::int AS count FROM mail_send_snapshots WHERE draft_id = $1',
      [saved.id],
    )
    assert.equal(snapshots.rows[0].count, 1)
    const external = await pool.query(
      'SELECT count(*)::int AS count FROM mail_external_outbox WHERE draft_id = $1',
      [saved.id],
    )
    assert.equal(external.rows[0].count, 1)
    const members = await pool.query(
      `SELECT count(*)::int AS count FROM notification_outbox
      WHERE source_type = 'mail_draft' AND source_id = $1`,
      [saved.id],
    )
    assert.equal(members.rows[0].count, 1)
    const accounts = await pool.query(
      'SELECT count(*)::int AS count FROM hub_accounts WHERE lower(email) = $1',
      [address],
    )
    assert.equal(accounts.rows[0].count, 0)
    const audit = await pool.query(
      `SELECT after_data::text AS after FROM governance_audit
      WHERE action = 'mail.draft_queued' AND target_id = $1`,
      [saved.id],
    )
    assert.equal(audit.rows[0].after.includes(address), false)
    assert.equal(audit.rows[0].after.includes(saved.title), false)

    const changed = await saveMailDraft(
      admin,
      draftBody('Synthetic stale queue title', {
        type: 'individual',
        externalEmails: [`stale-${randomUUID()}@example.invalid`],
      }),
    )
    addressKeys.push(changed.externalRecipients[0])
    const staleReview = await reviewMailDraft(admin, changed.id)
    await saveMailDraft(
      admin,
      draftBody('Synthetic edited after review', {
        type: 'individual',
        externalEmails: changed.externalRecipients,
      }),
      changed.id,
    )
    await assert.rejects(
      () => queueMailDraft(admin, changed.id, staleReview.reviewId),
      (error) => error.code === 'stale_review',
    )
    const stillDraft = await pool.query(
      'SELECT status FROM mail_drafts WHERE id = $1',
      [changed.id],
    )
    assert.equal(stillDraft.rows[0].status, 'draft')

    await pool.query(`
    CREATE OR REPLACE FUNCTION mail_external_outbox_fail_test() RETURNS trigger AS $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM mail_external_destinations destination
         WHERE destination.id = NEW.destination_id
           AND destination.address_key LIKE 'rollback-%@example.invalid'
      ) THEN
        RAISE EXCEPTION 'synthetic external outbox failure';
      END IF;
      RETURN NEW;
    END $$ LANGUAGE plpgsql`)
    await pool.query(`
    CREATE TRIGGER mail_external_outbox_fail_test
    BEFORE INSERT ON mail_external_outbox
    FOR EACH ROW EXECUTE FUNCTION mail_external_outbox_fail_test()`)
    const rollbackAddress = `rollback-${randomUUID()}@example.invalid`
    addressKeys.push(rollbackAddress)
    const rollbackDraft = await saveMailDraft(
      admin,
      draftBody('Synthetic rollback queue', {
        type: 'individual',
        accountIds: [member.id],
        externalEmails: [rollbackAddress],
      }),
    )
    const rollbackReview = await reviewMailDraft(admin, rollbackDraft.id)
    await assert.rejects(() =>
      queueMailDraft(admin, rollbackDraft.id, rollbackReview.reviewId),
    )
    const rolled = await pool.query(
      'SELECT status FROM mail_drafts WHERE id = $1',
      [rollbackDraft.id],
    )
    assert.equal(rolled.rows[0].status, 'draft')
    const leftover = await pool.query(
      `SELECT
       (SELECT count(*) FROM mail_send_snapshots WHERE draft_id = $1) AS snapshots,
       (SELECT count(*) FROM notification_outbox
         WHERE source_type = 'mail_draft' AND source_id = $1::text) AS members,
       (SELECT count(*) FROM mail_external_destinations WHERE address_key = $2) AS destinations`,
      [rollbackDraft.id, rollbackAddress],
    )
    assert.equal(Number(leftover.rows[0].snapshots), 0)
    assert.equal(Number(leftover.rows[0].members), 0)
    assert.equal(Number(leftover.rows[0].destinations), 0)
    await pool.query(
      'DROP TRIGGER IF EXISTS mail_external_outbox_fail_test ON mail_external_outbox',
    )
  },
)

test(
  'hidden and later-registered addresses do not bypass member protections',
  { skip },
  async () => {
    const hidden = await insertAccount({
      role: 'member',
      email: `hidden-${randomUUID()}@example.invalid`,
      name: `Synthetic Unlisted ${randomUUID()}`,
      verified: false,
    })
    useMailEnv()
    const preview = await previewMailDraft(admin, {
      type: 'individual',
      externalEmails: [hidden.email],
    })
    assert.equal(preview.count, 0)
    assert.equal(preview.excluded, 1)
    assert.equal(JSON.stringify(preview).includes(hidden.name), false)
    const blocked = await saveMailDraft(
      admin,
      draftBody('Synthetic hidden address', {
        type: 'individual',
        externalEmails: [hidden.email],
      }),
    )
    const review = await reviewMailDraft(admin, blocked.id)
    assert.equal(review.destinations.length, 0)
    assert.equal(JSON.stringify(review).includes(hidden.name), false)
    await assert.rejects(
      () => queueMailDraft(admin, blocked.id, review.reviewId),
      (error) =>
        error.code === 'validation' &&
        error.message ===
          'Choose at least one recipient who can receive this mail.' &&
        !error.message.includes(hidden.email) &&
        !error.message.toLowerCase().includes('unverified'),
    )

    const typed = `typed-${randomUUID()}@example.invalid`
    addressKeys.push(typed)
    const typedDraft = await saveMailDraft(
      admin,
      draftBody('Synthetic typed member', {
        type: 'individual',
        externalEmails: [typed],
      }),
    )
    const typedReview = await reviewMailDraft(admin, typedDraft.id)
    assert.equal(typedReview.destinations[0].kind, 'address')
    assert.equal(typedReview.destinations[0].name, undefined)
    const queued = await queueMailDraft(
      admin,
      typedDraft.id,
      typedReview.reviewId,
    )
    const registered = await insertAccount({
      role: 'member',
      email: typed,
      name: `Synthetic Later ${randomUUID()}`,
      verified: false,
    })
    const outbox = (
      await pool.query(
        `SELECT id, destination_id, snapshot_id, draft_id, author_id, category, attempts
         FROM mail_external_outbox WHERE draft_id = $1`,
        [typedDraft.id],
      )
    ).rows[0]
    await pool.query(
      `UPDATE mail_external_outbox
        SET status = 'sending', attempts = 1, lease_until = now() + interval '5 minutes'
      WHERE id = $1`,
      [outbox.id],
    )
    const logs = watchLogs()
    let result
    try {
      result = await processExternalMail(
        {
          id: outbox.id,
          destinationId: outbox.destination_id,
          snapshotId: outbox.snapshot_id,
          draftId: outbox.draft_id,
          authorId: outbox.author_id,
          category: outbox.category,
          attempts: 1,
        },
        process.env,
      )
    } finally {
      logs.restore()
    }
    assert.equal(result.status, 'suppressed')
    assert.equal(
      logs.lines.some((line) => line.includes(typed)),
      false,
    )
    const stored = await pool.query(
      'SELECT status, last_error_code FROM mail_external_outbox WHERE id = $1',
      [outbox.id],
    )
    assert.equal(stored.rows[0].status, 'suppressed')
    assert.equal(stored.rows[0].last_error_code, 'suppressed')
    const report = await deliveryReport(admin, queued.id)
    assert.equal(report.recipients[0].kind, 'address')
    assert.equal(report.recipients[0].name, undefined)
    assert.equal(report.recipients[0].email, typed)
    assert.equal(JSON.stringify(report).includes(registered.name), false)
  },
)

test(
  'smtp acceptance, failures, suppression, and budgets stay on the external queue',
  { skip },
  async () => {
    useMailEnv()
    const address = `smtp-${randomUUID()}@example.invalid`
    addressKeys.push(address)
    const saved = await saveMailDraft(
      admin,
      draftBody('Synthetic smtp draft', {
        type: 'individual',
        externalEmails: [address],
      }),
    )
    const review = await reviewMailDraft(admin, saved.id)
    await queueMailDraft(admin, saved.id, review.reviewId)
    const outbox = (
      await pool.query(
        `SELECT id, destination_id, snapshot_id, draft_id, author_id, category
         FROM mail_external_outbox WHERE draft_id = $1`,
        [saved.id],
      )
    ).rows[0]
    const sink = await smtpSink(250)
    resetEmailTransportForTests()
    const mailEnv = {
      ...process.env,
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(sink.port),
      SMTP_REQUIRE_TLS: 'false',
      EMAIL_RECIPIENT_ALLOWLIST: address,
      NODE_ENV: 'test',
    }
    await pool.query(
      `UPDATE mail_external_outbox
        SET status = 'sending', attempts = 1, lease_until = now() + interval '5 minutes'
      WHERE id = $1`,
      [outbox.id],
    )
    const logs = watchLogs()
    let accepted
    try {
      accepted = await processExternalMail(
        {
          id: outbox.id,
          destinationId: outbox.destination_id,
          snapshotId: outbox.snapshot_id,
          draftId: outbox.draft_id,
          authorId: outbox.author_id,
          category: outbox.category,
          attempts: 1,
        },
        mailEnv,
      )
    } finally {
      logs.restore()
      await sink.close()
    }
    assert.equal(accepted.status, 'sent')
    assert.equal(sink.messages.length, 1)
    assert.equal(sink.messages[0].includes(address), true)
    assert.equal(sink.messages[0].includes(member.email), false)
    assert.equal(
      logs.lines.some((line) => line.includes(address)),
      false,
    )
    const report = await deliveryReport(admin, saved.id)
    assert.equal(report.counts.accepted, 1)
    assert.equal(report.recipients[0].status, 'accepted')

    const deniedAddress = `denied-${randomUUID()}@example.invalid`
    addressKeys.push(deniedAddress)
    const deniedDraft = await saveMailDraft(
      admin,
      draftBody('Synthetic allowlist draft', {
        type: 'individual',
        externalEmails: [deniedAddress],
      }),
    )
    const deniedReview = await reviewMailDraft(admin, deniedDraft.id)
    await queueMailDraft(admin, deniedDraft.id, deniedReview.reviewId)
    const deniedRow = (
      await pool.query(
        `SELECT id, destination_id, snapshot_id, draft_id, author_id, category
         FROM mail_external_outbox WHERE draft_id = $1`,
        [deniedDraft.id],
      )
    ).rows[0]
    await pool.query(
      `UPDATE mail_external_outbox
        SET status = 'sending', attempts = 1, lease_until = now() + interval '5 minutes'
      WHERE id = $1`,
      [deniedRow.id],
    )
    resetEmailTransportForTests()
    const denied = await processExternalMail(
      { ...publicItem(deniedRow), attempts: 1 },
      { ...mailEnv, EMAIL_RECIPIENT_ALLOWLIST: 'other@example.invalid' },
    )
    assert.equal(denied.status, 'failed')
    const deniedStored = await pool.query(
      'SELECT last_error_code FROM mail_external_outbox WHERE id = $1',
      [deniedRow.id],
    )
    assert.equal(
      deniedStored.rows[0].last_error_code,
      'recipient_not_allowlisted',
    )
    const suppression = await pool.query(
      `SELECT count(*)::int AS count FROM mail_external_suppressions
      WHERE address_key = $1`,
      [deniedAddress],
    )
    assert.equal(suppression.rows[0].count, 0)

    const optOut = `optout-${randomUUID()}@example.invalid`
    addressKeys.push(optOut)
    const client = await pool.connect()
    try {
      await upsertDestination(client, optOut)
      await client.query(
        `INSERT INTO mail_external_suppressions(address_key, scope, category, reason)
       VALUES($1, 'category', 'group_mail', 'opt_out')`,
        [optOut],
      )
      assert.equal(
        await externalAddressBlocked(client, optOut, 'group_mail'),
        'category',
      )
      assert.equal(await externalAddressBlocked(client, optOut, 'digest'), null)
    } finally {
      client.release()
    }

    const parkedSeed = await pool.query(
      `SELECT id FROM mail_external_outbox
      WHERE status IN ('queued', 'retry') AND author_id = $1
      LIMIT 1`,
      [admin.id],
    )
    if (parkedSeed.rows[0]) {
      const parked = await parkOtherMail(parkedSeed.rows[0].id)
      try {
        const first = await claimDueExternal({
          env: {
            ...mailEnv,
            EMAIL_EXTERNAL_MAX_PER_DAY: '1000000',
            EMAIL_MAX_PER_DAY: '1000000',
            EMAIL_EXTERNAL_MAX_PER_ADDRESS_PER_DAY: '100',
            EMAIL_EXTERNAL_MAX_PER_AUTHOR_PER_DAY: '100000',
          },
        })
        const second = await claimDueExternal({
          env: {
            ...mailEnv,
            EMAIL_EXTERNAL_MAX_PER_DAY: '1000000',
            EMAIL_MAX_PER_DAY: '1000000',
          },
        })
        const claims = [first.item?.id, second.item?.id].filter(
          (id) => id === parkedSeed.rows[0].id,
        )
        assert.equal(claims.length <= 1, true)
      } finally {
        await restoreParked(parked)
      }
    }

    await pool.query(
      `UPDATE mail_external_outbox
        SET status = 'sending', lease_until = now() - interval '1 minute'
      WHERE id = $1`,
      [outbox.id],
    )
    await requeueExpiredExternalLeases()
    const recovered = await pool.query(
      'SELECT status, last_error_code FROM mail_external_outbox WHERE id = $1',
      [outbox.id],
    )
    assert.equal(recovered.rows[0].status, 'retry')
    assert.equal(recovered.rows[0].last_error_code, 'lease_expired')
  },
)

test(
  'provider events and unsubscribe are idempotent and do not echo an address',
  { skip },
  async () => {
    const first = `bounce-${randomUUID()}@example.invalid`
    const second = `other-bounce-${randomUUID()}@example.invalid`
    addressKeys.push(first, second)
    const eventId = `event-${randomUUID()}`
    const secret = process.env.EMAIL_WEBHOOK_SECRET
    const one = await post('/api/notifications/provider-events', {
      headers: { 'x-email-webhook-secret': secret },
      body: { event: 'hard_bounce', providerEventId: eventId, email: first },
    })
    assert.equal(one.status, 202)
    const replay = await post('/api/notifications/provider-events', {
      headers: { 'x-email-webhook-secret': secret },
      body: { event: 'complaint', providerEventId: eventId, email: second },
    })
    assert.equal(replay.status, 202)
    const rows = await pool.query(
      `SELECT address_key, reason FROM mail_external_suppressions
      WHERE provider_event_id = $1`,
      [eventId],
    )
    assert.equal(rows.rowCount, 1)
    assert.equal(rows.rows[0].address_key, first)
    assert.equal(rows.rows[0].reason, 'hard_bounce')
    const ignored = await post('/api/notifications/provider-events', {
      headers: { 'x-email-webhook-secret': secret },
      body: {
        event: 'opened',
        providerEventId: `open-${randomUUID()}`,
        email: first,
      },
    })
    assert.equal(ignored.status, 202)
    assert.equal(ignored.data.ignored, true)

    const destinationId = (
      await pool.query(
        'SELECT id FROM mail_external_destinations WHERE address_key = $1',
        [first],
      )
    ).rows[0].id
    const token = createExternalUnsubscribeToken(destinationId, 'digest')
    const page = await fetch(
      `${origin}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`,
    )
    const html = await page.text()
    assert.equal(page.status, 200)
    assert.equal(html.includes(first), false)
    assert.equal(html.includes('this category at this address'), true)
    const category = await pool.query(
      `SELECT category FROM mail_external_suppressions
      WHERE address_key = $1 AND scope = 'category' AND category = 'digest'`,
      [first],
    )
    assert.equal(category.rowCount, 1)
    const tampered = `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`
    const broken = await fetch(
      `${origin}/api/notifications/unsubscribe?token=${encodeURIComponent(tampered)}`,
      { method: 'POST' },
    )
    const brokenHtml = await broken.text()
    assert.equal(broken.status, 400)
    assert.equal(brokenHtml.includes(first), false)
  },
)

test(
  'revoked authority cancels pending external mail and the flag releases a claim',
  { skip },
  async () => {
    useMailEnv()
    const address = `revoke-${randomUUID()}@example.invalid`
    addressKeys.push(address)
    const saved = await saveMailDraft(
      admin,
      draftBody('Synthetic revoke draft', {
        type: 'individual',
        externalEmails: [address],
      }),
    )
    const review = await reviewMailDraft(admin, saved.id)
    useMailEnv({ MAIL_EXTERNAL_SEND_ENABLED: 'false' })
    await assert.rejects(
      () => queueMailDraft(admin, saved.id, review.reviewId),
      (error) => error.code === 'external_disabled',
    )
    const paused = await pool.query(
      'SELECT status FROM mail_drafts WHERE id = $1',
      [saved.id],
    )
    assert.equal(paused.rows[0].status, 'draft')
    useMailEnv()
    await queueMailDraft(admin, saved.id, review.reviewId)
    const row = (
      await pool.query(
        `SELECT id, destination_id, snapshot_id, draft_id, author_id, category, attempts
         FROM mail_external_outbox WHERE draft_id = $1`,
        [saved.id],
      )
    ).rows[0]
    await pool.query(
      `UPDATE mail_external_outbox
        SET status = 'sending', attempts = 1, lease_until = now() + interval '5 minutes'
      WHERE id = $1`,
      [row.id],
    )
    const released = await processExternalMail(
      { ...publicItem(row), attempts: 1 },
      { ...process.env, MAIL_EXTERNAL_SEND_ENABLED: 'false' },
    )
    assert.equal(released.status, 'paused')
    const requeued = await pool.query(
      'SELECT status, attempts FROM mail_external_outbox WHERE id = $1',
      [row.id],
    )
    assert.equal(requeued.rows[0].status, 'queued')
    assert.equal(Number(requeued.rows[0].attempts), 0)

    await pool.query(
      `UPDATE mail_external_outbox
        SET status = 'sending', attempts = 1, lease_until = now() + interval '5 minutes'
      WHERE id = $1`,
      [row.id],
    )
    await pool.query(`UPDATE hub_accounts SET role = 'member' WHERE id = $1`, [
      admin.id,
    ])
    const cancelled = await processExternalMail(
      { ...publicItem(row), attempts: 1 },
      process.env,
    )
    assert.equal(cancelled.status, 'cancelled')
    await pool.query(`UPDATE hub_accounts SET role = 'admin' WHERE id = $1`, [
      admin.id,
    ])
    const finalRow = await pool.query(
      'SELECT status FROM mail_external_outbox WHERE id = $1',
      [row.id],
    )
    assert.equal(finalRow.rows[0].status, 'cancelled')
    const claimed = await claimDueExternal({
      env: {
        ...process.env,
        EMAIL_EXTERNAL_MAX_PER_DAY: '1000000',
        EMAIL_MAX_PER_DAY: '1000000',
      },
    })
    assert.notEqual(claimed.item?.id, row.id)
  },
)

test(
  'redaction keeps the suppression key and clears the stored address',
  { skip },
  async () => {
    const address = `redact-${randomUUID()}@example.invalid`
    addressKeys.push(address)
    const client = await pool.connect()
    try {
      const destinationId = await upsertDestination(client, address)
      await client.query(
        `UPDATE mail_external_destinations
          SET created_at = now() - interval '10 days'
        WHERE id = $1`,
        [destinationId],
      )
      await redactExpiredExternalAddresses({
        MAIL_EXTERNAL_ADDRESS_RETENTION_DAYS: '1',
      })
      const redacted = (
        await client.query(
          'SELECT address, address_key, address_redacted_at FROM mail_external_destinations WHERE id = $1',
          [destinationId],
        )
      ).rows[0]
      assert.equal(redacted.address, '')
      assert.equal(redacted.address_key, address)
      assert.ok(redacted.address_redacted_at)
      await upsertDestination(client, address)
      const restored = (
        await client.query(
          'SELECT address, address_redacted_at FROM mail_external_destinations WHERE id = $1',
          [destinationId],
        )
      ).rows[0]
      assert.equal(restored.address, address)
      assert.equal(restored.address_redacted_at, null)
    } finally {
      client.release()
    }
  },
)

test(
  'temporary smtp failure retries, exhaustion fails, and workers share one daily cap',
  { skip },
  async () => {
    useMailEnv()
    const temporaryAddress = `temp-${randomUUID()}@example.invalid`
    const temporary = await queueAddress(
      'Synthetic temporary smtp',
      temporaryAddress,
    )
    const temporaryRow = await markSending(temporary.id, 1)
    const temporarySink = await smtpSink(450)
    resetEmailTransportForTests()
    const temporaryEnv = {
      ...process.env,
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(temporarySink.port),
      SMTP_REQUIRE_TLS: 'false',
      EMAIL_RECIPIENT_ALLOWLIST: temporaryAddress,
      NODE_ENV: 'test',
    }
    let deferred
    try {
      deferred = await processExternalMail(
        { ...publicItem(temporaryRow), attempts: 1 },
        temporaryEnv,
      )
    } finally {
      await temporarySink.close()
    }
    assert.equal(deferred.status, 'retry')
    const deferredRow = await pool.query(
      'SELECT status, last_error_code FROM mail_external_outbox WHERE id = $1',
      [temporaryRow.id],
    )
    assert.equal(deferredRow.rows[0].status, 'retry')
    assert.equal(
      ['EENVELOPE', '450', 'smtp_error'].includes(
        deferredRow.rows[0].last_error_code,
      ),
      true,
    )
    const temporarySuppression = await pool.query(
      `SELECT count(*)::int AS count FROM mail_external_suppressions
      WHERE address_key = $1`,
      [temporaryAddress],
    )
    assert.equal(temporarySuppression.rows[0].count, 0)

    const exhaustedAddress = `exhaust-${randomUUID()}@example.invalid`
    const exhausted = await queueAddress(
      'Synthetic exhausted smtp',
      exhaustedAddress,
    )
    const exhaustedRow = await markSending(exhausted.id, 5)
    const exhaustedSink = await smtpSink(450)
    resetEmailTransportForTests()
    let rejected
    try {
      rejected = await processExternalMail(
        { ...publicItem(exhaustedRow), attempts: 5 },
        {
          ...temporaryEnv,
          SMTP_PORT: String(exhaustedSink.port),
          EMAIL_RECIPIENT_ALLOWLIST: exhaustedAddress,
        },
      )
    } finally {
      await exhaustedSink.close()
    }
    assert.equal(rejected.status, 'failed')
    const exhaustedStored = await pool.query(
      'SELECT status, last_error_code FROM mail_external_outbox WHERE id = $1',
      [exhaustedRow.id],
    )
    assert.equal(exhaustedStored.rows[0].status, 'failed')
    assert.notEqual(
      exhaustedStored.rows[0].last_error_code,
      'recipient_not_allowlisted',
    )
    const exhaustedSuppression = await pool.query(
      `SELECT count(*)::int AS count FROM mail_external_suppressions
      WHERE address_key = $1`,
      [exhaustedAddress],
    )
    assert.equal(exhaustedSuppression.rows[0].count, 0)

    const countedAddress = `counted-${randomUUID()}@example.invalid`
    const counted = await queueAddress('Synthetic counted send', countedAddress)
    await pool.query(
      `UPDATE mail_external_outbox
          SET status = 'sent', sent_at = now(), lease_until = NULL
        WHERE draft_id = $1`,
      [counted.id],
    )
    const externalCount = Number(
      (
        await pool.query(
          `SELECT count(*)::int AS count FROM mail_external_outbox
            WHERE (status = 'sent' AND sent_at >= $1)
               OR (status = 'sending' AND lease_until > now())`,
          [startOfUtcDay().toISOString()],
        )
      ).rows[0].count,
    )
    assert.ok(externalCount >= 1)
    const blockedAddress = `capped-${randomUUID()}@example.invalid`
    const blocked = await queueAddress('Synthetic capped send', blockedAddress)
    const blockedRow = (
      await pool.query(
        'SELECT id FROM mail_external_outbox WHERE draft_id = $1',
        [blocked.id],
      )
    ).rows[0]
    const parked = await parkOtherMail(blockedRow.id)
    try {
      const capped = await claimDueExternal({
        env: {
          ...process.env,
          EMAIL_EXTERNAL_MAX_PER_DAY: String(externalCount),
          EMAIL_MAX_PER_DAY: '1000000',
          EMAIL_EXTERNAL_MAX_PER_ADDRESS_PER_DAY: '100',
          EMAIL_EXTERNAL_MAX_PER_AUTHOR_PER_DAY: '100000',
        },
      })
      assert.equal(capped.capped, true)
      assert.equal(capped.item, null)
      const stillQueued = await pool.query(
        'SELECT status FROM mail_external_outbox WHERE id = $1',
        [blockedRow.id],
      )
      assert.equal(stillQueued.rows[0].status, 'queued')
    } finally {
      await restoreParked(parked)
    }

    const secondAddress = `second-${randomUUID()}@example.invalid`
    const second = await queueAddress('Synthetic second budget', secondAddress)
    const secondRow = (
      await pool.query(
        'SELECT id FROM mail_external_outbox WHERE draft_id = $1',
        [second.id],
      )
    ).rows[0]
    const budgetParked = await parkOtherMail(blockedRow.id)
    await pool.query(
      `UPDATE mail_external_outbox
          SET available_at = now() - interval '1 minute'
        WHERE id = ANY($1::uuid[])`,
      [[blockedRow.id, secondRow.id]],
    )
    try {
      const budgetEnv = {
        ...process.env,
        EMAIL_EXTERNAL_MAX_PER_DAY: String(externalCount + 1),
        EMAIL_MAX_PER_DAY: '1000000',
        EMAIL_EXTERNAL_MAX_PER_ADDRESS_PER_DAY: '100',
        EMAIL_EXTERNAL_MAX_PER_AUTHOR_PER_DAY: '100000',
      }
      const [firstClaim, secondClaim] = await Promise.all([
        claimDueExternal({ env: budgetEnv }),
        claimDueExternal({ env: budgetEnv }),
      ])
      const claimedIds = [firstClaim.item?.id, secondClaim.item?.id].filter(
        (id) => id === blockedRow.id || id === secondRow.id,
      )
      assert.equal(claimedIds.length, 1)
      const statuses = await pool.query(
        `SELECT id, status FROM mail_external_outbox WHERE id = ANY($1::uuid[])`,
        [[blockedRow.id, secondRow.id]],
      )
      const sending = statuses.rows.filter((row) => row.status === 'sending')
      assert.equal(sending.length, 1)
    } finally {
      await restoreParked(budgetParked)
    }
  },
)

async function queueAddress(title, address) {
  addressKeys.push(address)
  const saved = await saveMailDraft(
    admin,
    draftBody(title, {
      type: 'individual',
      externalEmails: [address],
    }),
  )
  const review = await reviewMailDraft(admin, saved.id)
  await queueMailDraft(admin, saved.id, review.reviewId)
  return saved
}

async function markSending(draftId, attempts) {
  const row = (
    await pool.query(
      `SELECT id, destination_id, snapshot_id, draft_id, author_id, category, attempts
         FROM mail_external_outbox WHERE draft_id = $1`,
      [draftId],
    )
  ).rows[0]
  await pool.query(
    `UPDATE mail_external_outbox
        SET status = 'sending', attempts = $2, lease_until = now() + interval '5 minutes'
      WHERE id = $1`,
    [row.id, attempts],
  )
  return row
}

function publicItem(row) {
  return {
    id: row.id,
    destinationId: row.destination_id,
    snapshotId: row.snapshot_id,
    draftId: row.draft_id,
    authorId: row.author_id,
    category: row.category,
    attempts: row.attempts,
  }
}
