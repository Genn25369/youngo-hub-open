import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { before, after, test } from 'node:test'
import { startTestHub } from '../../scripts/ci/runtime.mjs'

// Personas: reviewer = platform admin; contact = finance Contact Point
// (assignment); member = ordinary sender, later made a Focal Point;
// editor = ordinary sender. Protected text must never reach the admin before
// a grant.
let hub, admin, member, contact, editor
const PROTECTED_SUBJECT = 'Protected fixture subject'
const PROTECTED_BODY = 'Protected fixture body from a mandate holder.'
const OPEN_SUBJECT = 'Open fixture subject'
const OPEN_BODY = 'Open fixture body from an ordinary member.'
let protectedId, openId, accessId

before(async () => {
  hub = await startTestHub()
  admin = await hub.login('reviewer')
  member = await hub.login('member')
  contact = await hub.login('contact')
  editor = await hub.login('editor')
})

after(async () => {
  if (hub) await hub.close()
})

async function call(path, cookie, body, expected, method) {
  const result = await hub.request(path, { cookie, body, method })
  assert.equal(result.response.status, expected, JSON.stringify(result.data))
  return result.data
}

async function send(cookie, subject, body) {
  const data = await call(
    '/api/member/wg/finance/contact-requests',
    cookie,
    { kind: 'message', subject, body, clientRequestId: randomUUID() },
    201,
  )
  return data.item.id
}

async function auditRows(action) {
  const { rows } = await hub.pool.query(
    `SELECT target_id, reason, before_data::text AS b, after_data::text AS a
     FROM governance_audit WHERE action = $1 ORDER BY created_at`,
    [action],
  )
  return rows
}

test('a contact point can give only one reply per message', async () => {
  const id = await send(editor, OPEN_SUBJECT, OPEN_BODY)
  openId = id
  await call(
    `/api/member/cp/finance/contact-requests/${id}/reply`,
    contact,
    { body: 'First and only reply.', status: 'answered' },
    200,
  )
  const second = await call(
    `/api/member/cp/finance/contact-requests/${id}/reply`,
    contact,
    { body: 'A second reply should be refused.', status: 'answered' },
    409,
  )
  assert.equal(second.error.code, 'already_replied')
  const closed = await call(
    `/api/member/cp/finance/contact-requests/${id}/reply`,
    contact,
    { status: 'closed' },
    200,
  )
  assert.equal(closed.item.reply.body, 'First and only reply.')
})

test('admins read non-protected messages directly, and the read is audited', async () => {
  await call('/api/member/admin/wg-contact-messages', member, undefined, 403)
  await call('/api/member/admin/wg-contact-messages', null, undefined, 401)
  const list = await call(
    '/api/member/admin/wg-contact-messages',
    admin,
    undefined,
    200,
  )
  const item = list.items.find((row) => row.id === openId)
  assert.equal(item.protected, false)
  assert.equal(item.subject, OPEN_SUBJECT)
  assert.equal(item.body, OPEN_BODY)
  const one = await call(
    `/api/member/admin/wg-contact-messages/${openId}`,
    admin,
    undefined,
    200,
  )
  assert.equal(one.item.body, OPEN_BODY)
  assert.ok((await auditRows('wg_contact_request.admin_listed')).length >= 1)
  const reads = await auditRows('wg_contact_request.admin_read')
  assert.ok(
    reads.some((row) => row.target_id === openId && /direct/.test(row.a)),
  )
  const refused = await call(
    `/api/member/admin/wg-contact-messages/${openId}/access-requests`,
    admin,
    { reason: 'Not needed for this one' },
    409,
  )
  assert.equal(refused.error.code, 'not_protected')
})

test('a mandate holder sender protects the message; admin sees no content', async () => {
  await hub.pool.query(
    "UPDATE hub_accounts SET role='focal_point' WHERE id=$1",
    [hub.personas.member.id],
  )
  protectedId = await send(member, PROTECTED_SUBJECT, PROTECTED_BODY)
  const list = await call(
    '/api/member/admin/wg-contact-messages',
    admin,
    undefined,
    200,
  )
  const raw = JSON.stringify(list)
  assert.doesNotMatch(raw, /Protected fixture/)
  const item = list.items.find((row) => row.id === protectedId)
  assert.equal(item.protected, true)
  assert.equal(item.protectedBecause, 'sender')
  assert.equal(item.access.state, 'none')
  assert.equal(item.workingGroup.slug, 'finance')
  assert.ok(item.createdAt)
  for (const key of ['subject', 'body', 'from', 'reply'])
    assert.equal(item[key], undefined)
  const blocked = await call(
    `/api/member/admin/wg-contact-messages/${protectedId}`,
    admin,
    undefined,
    403,
  )
  assert.equal(blocked.error.code, 'permission_required')
  assert.doesNotMatch(JSON.stringify(blocked), /Protected fixture/)
  // Sender and contact points keep their access.
  const mine = await call(
    '/api/member/wg/finance/contact-requests/mine',
    member,
    undefined,
    200,
  )
  assert.ok(mine.items.some((row) => row.id === protectedId))
  const inbox = await call(
    '/api/member/cp/finance/contact-requests',
    contact,
    undefined,
    200,
  )
  assert.ok(inbox.items.some((row) => row.id === protectedId))
})

test('admin asks with a reason; the mandate holder is notified in-app only', async () => {
  await call(
    `/api/member/admin/wg-contact-messages/${protectedId}/access-requests`,
    admin,
    { reason: 'no' },
    400,
  )
  const asked = await call(
    `/api/member/admin/wg-contact-messages/${protectedId}/access-requests`,
    admin,
    { reason: 'Checking a reported conduct concern.' },
    201,
  )
  accessId = asked.request.id
  await call(
    `/api/member/admin/wg-contact-messages/${protectedId}/access-requests`,
    admin,
    { reason: 'Asking again while pending.' },
    409,
  )
  const notes = await hub.pool.query(
    `SELECT account_id, action_url FROM member_notifications
     WHERE kind='wg_contact_access_request' AND source_id=$1`,
    [accessId],
  )
  assert.deepEqual(
    notes.rows.map((row) => row.account_id),
    [hub.personas.member.id],
  )
  assert.equal(notes.rows[0].action_url, '/groups/finance#contact-access')
  const mail = await hub.pool.query(
    "SELECT count(*)::int AS n FROM notification_outbox WHERE source_type='wg_contact_access_request'",
  )
  assert.equal(mail.rows[0].n, 0)
  const requests = await auditRows('wg_contact_access.requested')
  assert.equal(requests.length, 1)
  assert.match(requests[0].reason, /conduct concern/)

  const forHolder = await call(
    '/api/member/wg-contact-access-requests/mine',
    member,
    undefined,
    200,
  )
  const req = forHolder.items.find((row) => row.id === accessId)
  assert.equal(req.state, 'pending')
  assert.equal(req.message.subject, PROTECTED_SUBJECT)
  const forOther = await call(
    '/api/member/wg-contact-access-requests/mine',
    editor,
    undefined,
    200,
  )
  assert.equal(forOther.items.length, 0)
  await call(
    `/api/member/wg-contact-access-requests/${accessId}/decision`,
    editor,
    { decision: 'grant' },
    404,
  )
  await call(
    `/api/member/wg-contact-access-requests/${accessId}/decision`,
    admin,
    { decision: 'grant' },
    404,
  )
})

test('denial keeps the message hidden; a later grant opens it for 7 days', async () => {
  await call(
    `/api/member/wg-contact-access-requests/${accessId}/decision`,
    member,
    { decision: 'deny' },
    200,
  )
  await call(
    `/api/member/admin/wg-contact-messages/${protectedId}`,
    admin,
    undefined,
    403,
  )
  let list = await call(
    '/api/member/admin/wg-contact-messages',
    admin,
    undefined,
    200,
  )
  let item = list.items.find((row) => row.id === protectedId)
  assert.equal(item.access.state, 'denied')
  assert.equal(item.subject, undefined)

  const again = await call(
    `/api/member/admin/wg-contact-messages/${protectedId}/access-requests`,
    admin,
    { reason: 'Second request with more context.' },
    201,
  )
  accessId = again.request.id
  await call(
    `/api/member/wg-contact-access-requests/${accessId}/decision`,
    member,
    { decision: 'grant' },
    200,
  )
  await call(
    `/api/member/wg-contact-access-requests/${accessId}/decision`,
    member,
    { decision: 'deny' },
    409,
  )
  const opened = await call(
    `/api/member/admin/wg-contact-messages/${protectedId}`,
    admin,
    undefined,
    200,
  )
  assert.equal(opened.item.body, PROTECTED_BODY)
  list = await call(
    '/api/member/admin/wg-contact-messages',
    admin,
    undefined,
    200,
  )
  item = list.items.find((row) => row.id === protectedId)
  assert.equal(item.access.state, 'granted')
  const days = (new Date(item.access.expiresAt) - Date.now()) / 86_400_000
  assert.ok(days > 6.9 && days <= 7.01, `grant lasts about 7 days: ${days}`)
  // Another admin does not inherit the grant.
  const otherAdmin = await hub.login('operator')
  await call(
    `/api/member/admin/wg-contact-messages/${protectedId}`,
    otherAdmin,
    undefined,
    403,
  )
  for (const action of [
    'wg_contact_access.denied',
    'wg_contact_access.granted',
  ])
    assert.equal((await auditRows(action)).length, 1)
  const reads = await auditRows('wg_contact_request.admin_read')
  assert.ok(
    reads.some((row) => row.target_id === protectedId && /grant/.test(row.a)),
  )
  const all = await hub.pool.query(
    `SELECT coalesce(reason,'') || coalesce(before_data::text,'') || coalesce(after_data::text,'') AS t
     FROM governance_audit WHERE action LIKE 'wg_contact_%'`,
  )
  for (const row of all.rows)
    assert.doesNotMatch(row.t, /fixture body|fixture subject/i)
})

test('revoking or expiring a grant hides the message again', async () => {
  await call(
    `/api/member/wg-contact-access-requests/${accessId}/revoke`,
    member,
    {},
    200,
  )
  await call(
    `/api/member/admin/wg-contact-messages/${protectedId}`,
    admin,
    undefined,
    403,
  )
  assert.equal((await auditRows('wg_contact_access.revoked')).length, 1)
  const third = await call(
    `/api/member/admin/wg-contact-messages/${protectedId}/access-requests`,
    admin,
    { reason: 'Third request after revocation.' },
    201,
  )
  await call(
    `/api/member/wg-contact-access-requests/${third.request.id}/decision`,
    member,
    { decision: 'grant' },
    200,
  )
  await hub.pool.query(
    "UPDATE wg_contact_access_requests SET grant_expires_at = now() - interval '1 minute' WHERE id=$1",
    [third.request.id],
  )
  await call(
    `/api/member/admin/wg-contact-messages/${protectedId}`,
    admin,
    undefined,
    403,
  )
})

test('a mandate-holder contact point protects messages sent to the group', async () => {
  await hub.pool.query(
    `INSERT INTO account_assignments(account_id,scope_type,scope_id,role,status)
     VALUES($1,'body','coordination','coordinator','active')
     ON CONFLICT DO NOTHING`,
    [hub.personas.contact.id],
  )
  const id = await send(
    editor,
    'Fixture to a mandate-holder CP',
    'Fixture body to a mandate-holder contact point.',
  )
  await call(
    `/api/member/admin/wg-contact-messages/${id}`,
    admin,
    undefined,
    403,
  )
  const asked = await call(
    `/api/member/admin/wg-contact-messages/${id}/access-requests`,
    admin,
    { reason: 'Reviewing group moderation.' },
    201,
  )
  const forCp = await call(
    '/api/member/wg-contact-access-requests/mine',
    contact,
    undefined,
    200,
  )
  assert.ok(forCp.items.some((row) => row.id === asked.request.id))
})
