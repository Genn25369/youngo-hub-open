import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { before, after, test } from 'node:test'
import { startTestHub } from '../../scripts/ci/runtime.mjs'
import { WORKING_GROUPS } from '../../shared/workingGroups.js'

// The synthetic "contact" persona is a finance Contact Point through
// account_assignments only; "editor" becomes a finance Lead through the
// workspace role only. Both must appear and both must be notified.
let hub, member, contact, editor, admin, pending
const SECRET_BODY = 'Fixture body: please add me to the finance call agenda.'

before(async () => {
  hub = await startTestHub()
  await hub.pool.query(
    `INSERT INTO wg_workspace_progress(account_id,wg_slug,presentation_ok,rules_ok,unlocked_at,status,role_in_wg)
     VALUES($1,'finance',true,true,now(),'active','lead')
     ON CONFLICT (account_id, wg_slug) DO UPDATE SET status='active', role_in_wg='lead'`,
    [hub.personas.editor.id],
  )
  await hub.pool.query(
    `INSERT INTO member_profiles(account_id,display_name,directory_visibility)
     VALUES($1,'Fixture Contact Point','members')
     ON CONFLICT (account_id) DO UPDATE SET display_name=EXCLUDED.display_name`,
    [hub.personas.contact.id],
  )
  member = await hub.login('member')
  contact = await hub.login('contact')
  editor = await hub.login('editor')
  admin = await hub.login('reviewer')
  pending = await hub.login('pending')
})

after(async () => {
  if (!hub) return
  try {
    await hub.pool.query(
      'DELETE FROM wg_contact_requests WHERE requester_account_id=$1',
      [hub.personas.member.id],
    )
  } finally {
    await hub.close()
  }
})

async function call(path, cookie, body, expected) {
  const result = await hub.request(path, { cookie, body })
  assert.equal(result.response.status, expected, JSON.stringify(result.data))
  return result
}

const message = (extra = {}) => ({
  kind: 'request',
  subject: 'Joining the next finance call',
  body: SECRET_BODY,
  clientRequestId: randomUUID(),
  ...extra,
})

test('contact points need a verified signed-in member', async () => {
  await call('/api/member/wg/finance/contact-points', null, undefined, 401)
  const locked = await hub.request('/api/member/wg/finance/contact-points', {
    cookie: pending,
  })
  assert.notEqual(locked.response.status, 200)
  await call(
    '/api/member/wg/not-a-group/contact-points',
    member,
    undefined,
    404,
  )
})

test('members see both Contact Point sources, with no contact details', async () => {
  const { data } = await call(
    '/api/member/wg/finance/contact-points',
    member,
    undefined,
    200,
  )
  const byId = new Map(data.items.map((item) => [item.id, item]))
  assert.equal(byId.get(hub.personas.contact.id)?.roleLabel, 'Contact Point')
  assert.equal(
    byId.get(hub.personas.contact.id)?.displayName,
    'Fixture Contact Point',
  )
  assert.equal(byId.get(hub.personas.editor.id)?.roleLabel, 'Lead')
  assert.equal(data.items[0].role, 'lead', 'Leads are listed first')
  assert.deepEqual(data.viewer, { isContactPoint: false, canMessage: true })
  const raw = JSON.stringify(data)
  assert.doesNotMatch(raw, /@|example\.invalid|email|phone|channel/i)
  for (const item of data.items)
    assert.deepEqual(Object.keys(item).sort(), [
      'displayName',
      'id',
      'photoUrl',
      'pronouns',
      'role',
      'roleLabel',
    ])

  const own = await call(
    '/api/member/wg/finance/contact-points',
    contact,
    undefined,
    200,
  )
  assert.deepEqual(own.data.viewer, { isContactPoint: true, canMessage: false })
})

test('a member message is stored once and reaches Contact Points in-app only', async () => {
  const invalid = await call(
    '/api/member/wg/finance/contact-requests',
    member,
    { kind: 'shout', subject: 'x', body: 'short' },
    400,
  )
  assert.ok(invalid.data.error.fields.kind)
  assert.ok(invalid.data.error.fields.subject)
  assert.ok(invalid.data.error.fields.body)

  const points = await call(
    '/api/member/wg/finance/contact-points',
    member,
    undefined,
    200,
  )
  const payload = message()
  const first = await call(
    '/api/member/wg/finance/contact-requests',
    member,
    payload,
    201,
  )
  assert.equal(first.data.notified, points.data.items.length)
  assert.equal(first.data.item.status, 'open')
  const again = await call(
    '/api/member/wg/finance/contact-requests',
    member,
    payload,
    200,
  )
  assert.equal(again.data.duplicate, true)
  assert.equal(again.data.item.id, first.data.item.id)
  const stored = await hub.pool.query(
    'SELECT count(*)::int AS n FROM wg_contact_requests WHERE client_request_id=$1',
    [payload.clientRequestId],
  )
  assert.equal(stored.rows[0].n, 1)

  const notes = await hub.pool.query(
    `SELECT account_id, title, body, action_url FROM member_notifications
     WHERE source_type='wg_contact_request' AND source_id=$1`,
    [first.data.item.id],
  )
  const notified = notes.rows.map((row) => row.account_id).sort()
  assert.deepEqual(notified, points.data.items.map((item) => item.id).sort())
  assert.ok(notified.includes(hub.personas.contact.id))
  assert.ok(notified.includes(hub.personas.editor.id))
  for (const row of notes.rows) {
    assert.equal(row.action_url, '/cp/finance#contact-requests')
    assert.doesNotMatch(row.body, /Fixture body/)
  }
  const email = await hub.pool.query(
    `SELECT count(*)::int AS n FROM notification_outbox
     WHERE source_type='wg_contact_request' OR source_id=$1`,
    [first.data.item.id],
  )
  assert.equal(email.rows[0].n, 0, 'No email is queued')
  const push = await hub.pool.query(
    `SELECT count(*)::int AS n FROM push_outbox p
     JOIN member_notifications n ON n.id=p.notification_id
     WHERE n.source_type='wg_contact_request'`,
  )
  assert.equal(push.rows[0].n, 0, 'No push is queued')
  const audit = await hub.pool.query(
    'SELECT after_data::text AS after FROM governance_audit WHERE target_id=$1',
    [first.data.item.id],
  )
  assert.equal(audit.rows.length, 1)
  assert.doesNotMatch(audit.rows[0].after, /Fixture body|Joining the next/)
})

test('only the group Contact Points read and answer; the member sees the reply', async () => {
  await call('/api/member/cp/finance/contact-requests', member, undefined, 403)
  await call('/api/member/cp/finance/contact-requests', admin, undefined, 403)
  const inbox = await call(
    '/api/member/cp/finance/contact-requests',
    contact,
    undefined,
    200,
  )
  const item = inbox.data.items.find((row) => row.body === SECRET_BODY)
  assert.ok(item)
  assert.equal(item.from.id, hub.personas.member.id)
  assert.doesNotMatch(JSON.stringify(inbox.data), /@|example\.invalid/)

  await call(
    `/api/member/cp/finance/contact-requests/${item.id}/reply`,
    member,
    { body: 'I am not a Contact Point.' },
    403,
  )
  await call(
    `/api/member/cp/finance/contact-requests/${item.id}/reply`,
    editor,
    { status: 'answered' },
    400,
  )
  const replied = await call(
    `/api/member/cp/finance/contact-requests/${item.id}/reply`,
    editor,
    { body: 'Added you to the agenda. See you Thursday.', status: 'answered' },
    200,
  )
  assert.equal(replied.data.item.status, 'answered')

  const mine = await call(
    '/api/member/wg/finance/contact-requests/mine',
    member,
    undefined,
    200,
  )
  const own = mine.data.items.find((row) => row.id === item.id)
  assert.equal(own.reply.body, 'Added you to the agenda. See you Thursday.')
  assert.equal(own.from, undefined)
  const notice = await hub.pool.query(
    `SELECT action_url FROM member_notifications
     WHERE account_id=$1 AND kind='wg_contact_reply' AND source_id=$2`,
    [hub.personas.member.id, item.id],
  )
  assert.equal(notice.rows[0]?.action_url, '/groups/finance#wg-contact')

  const otherGroup = await hub.request(
    `/api/member/cp/gender/contact-requests/${item.id}/reply`,
    { cookie: contact, body: { body: 'Wrong group' } },
  )
  assert.notEqual(otherGroup.response.status, 200)
})

test('groups without a Contact Point refuse messages instead of dropping them', async () => {
  const taken = await hub.pool.query(
    `SELECT scope_id AS slug FROM account_assignments WHERE scope_type='working_group' AND status='active'
     UNION SELECT wg_slug FROM wg_workspace_progress WHERE status='active' AND role_in_wg IN ('contact','lead')`,
  )
  const used = new Set(taken.rows.map((row) => row.slug))
  const empty = WORKING_GROUPS.find((group) => !used.has(group.slug))
  assert.ok(empty, 'a working group without Contact Points exists')
  const list = await call(
    `/api/member/wg/${empty.slug}/contact-points`,
    member,
    undefined,
    200,
  )
  assert.deepEqual(list.data, {
    items: [],
    viewer: { isContactPoint: false, canMessage: false },
  })
  const refused = await call(
    `/api/member/wg/${empty.slug}/contact-requests`,
    member,
    message(),
    409,
  )
  assert.equal(refused.data.error.code, 'no_contact_point')
})

test('each member may send five messages an hour; the sixth says when to retry', async () => {
  const sent = await hub.pool.query(
    `SELECT count(*)::int AS n FROM wg_contact_requests
     WHERE requester_account_id=$1 AND created_at > now() - interval '1 hour'`,
    [hub.personas.member.id],
  )
  for (let index = sent.rows[0].n; index < 5; index += 1)
    await call(
      '/api/member/wg/finance/contact-requests',
      member,
      message(),
      201,
    )
  const limited = await call(
    '/api/member/wg/finance/contact-requests',
    member,
    message(),
    429,
  )
  assert.equal(limited.data.error.code, 'rate_limited')
  assert.ok(Number(limited.response.headers.get('retry-after')) >= 60)
})
