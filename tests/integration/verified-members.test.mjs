import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { before, after, test } from 'node:test'
import { startTestHub } from '../../scripts/ci/runtime.mjs'

// Personas: reviewer = platform admin (no team role); editor = holds the
// membership_team team role (added here); member = ordinary member;
// contact = working-group Contact Point. Fake addresses only.
let hub, admin, team, member, contact
const domain = `verified-http-${randomUUID().slice(0, 8)}.example.invalid`
const PATH = '/api/member/team/membership/verified-list'

before(async () => {
  hub = await startTestHub()
  await hub.pool.query(
    `INSERT INTO account_assignments(account_id,scope_type,scope_id,role,status)
     VALUES($1,'team','membership_team','member','active')`,
    [hub.personas.editor.id],
  )
  await hub.pool.query(
    `INSERT INTO constituency_members (address_key,email,list_source,import_batch)
     VALUES ($1,$1,'constituency_list','http-test'), ($2,$2,'both','http-test')`,
    [`kept@${domain}`, `gone@${domain}`],
  )
  await hub.pool.query(
    `UPDATE constituency_members
        SET removed_at = now(), removal_kind = 'leaving_request',
            removal_reason = 'leaving Youngo', removal_source = 'contact_inbox',
            removal_requested_at = now(), removal_batch = 'http-test'
      WHERE address_key = $1`,
    [`gone@${domain}`],
  )
  admin = await hub.login('reviewer')
  team = await hub.login('editor')
  member = await hub.login('member')
  contact = await hub.login('contact')
})

after(async () => {
  if (!hub) return
  await hub.pool.query(
    "DELETE FROM account_assignments WHERE account_id = $1 AND scope_type = 'team' AND scope_id = 'membership_team'",
    [hub.personas.editor.id],
  )
  await hub.pool.query(
    'DELETE FROM constituency_members WHERE address_key LIKE $1',
    [`%@${domain}`],
  )
  await hub.close()
})

async function get(path, cookie) {
  return hub.request(path, { cookie })
}

test('signed-out visitors are refused', async () => {
  const { response, data } = await get(`${PATH}?search=${domain}`)
  assert.equal(response.status, 401)
  assert.ok(!JSON.stringify(data).includes(domain))
})

test('ordinary members and Contact Points are refused', async () => {
  for (const cookie of [member, contact]) {
    for (const status of ['current', 'removed']) {
      const { response, data } = await get(
        `${PATH}?status=${status}&search=${domain}`,
        cookie,
      )
      assert.equal(response.status, 403)
      assert.ok(!JSON.stringify(data).includes(domain))
    }
  }
})

test('an admin without the team role can read the list and the removals', async () => {
  const current = await get(`${PATH}?search=${domain}`, admin)
  assert.equal(current.response.status, 200, JSON.stringify(current.data))
  assert.equal(current.response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(
    current.data.items.map((i) => i.email),
    [`kept@${domain}`],
  )
  assert.ok(current.data.summary.current >= 1)
  const removed = await get(`${PATH}?status=removed&search=${domain}`, admin)
  assert.equal(removed.response.status, 200)
  assert.equal(removed.data.items.length, 1)
  assert.equal(removed.data.items[0].removalKind, 'leaving_request')
  assert.equal(removed.data.items[0].removalReason, 'leaving Youngo')
})

test('a Membership Team member can read the list', async () => {
  const { response, data } = await get(`${PATH}?search=${domain}`, team)
  assert.equal(response.status, 200)
  assert.equal(data.total, 1)
})

test('the rest of the Membership Team area stays closed to admins', async () => {
  const { response } = await get('/api/member/team/membership/overview', admin)
  assert.equal(response.status, 403)
})

test('the list is read-only over HTTP', async () => {
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
    const response = await fetch(`${hub.origin}${PATH}`, {
      method,
      headers: {
        Cookie: admin,
        Origin: hub.origin,
        'Content-Type': 'application/json',
      },
      body: '{}',
    })
    const text = await response.text()
    // No write handler: either refused or not found (the SPA fallback), and
    // never list data.
    assert.ok(
      [403, 404, 405].includes(response.status) ||
        /^<!DOCTYPE/i.test(text.trim()),
      method + ' ' + response.status,
    )
    assert.ok(!text.includes(domain), method)
  }
  const still = await get(`${PATH}?search=${domain}`, admin)
  assert.equal(still.data.total, 1)
})
