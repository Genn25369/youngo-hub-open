import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { before, after, test } from 'node:test'
import { startTestHub } from '../../scripts/ci/runtime.mjs'

let hub, member, editor, admin, pending

before(async () => {
  hub = await startTestHub()
  const seed = readFileSync(
    new URL(
      '../../scripts/database/seed-reforms-taskforces.sql',
      import.meta.url,
    ),
    'utf8',
  )
  await hub.pool.query(seed)
  await hub.pool.query(seed) // idempotent
  member = await hub.login('member')
  editor = await hub.login('editor')
  admin = await hub.login('reviewer')
  pending = await hub.login('pending')
})

after(async () => {
  if (!hub) return
  try {
    await hub.pool.query('DELETE FROM taskforce_memberships')
  } finally {
    await hub.close()
  }
})

async function call(path, cookie, body, expected) {
  const result = await hub.request(path, { cookie, body })
  assert.equal(result.response.status, expected, JSON.stringify(result.data))
  return result
}

const CARD = 'after-cop31-join-the-youngo-reforms-team'
const TF = 'reforms-finance-resources'

test('seed creates the Reforms campaign with the four workstreams and current WhatsApp links', async () => {
  const { rows } = await hub.pool.query(
    `SELECT t.key, t.source_stream_id, t.join_url, jsonb_array_length(t.sub_items) AS docs
       FROM taskforces t JOIN taskforce_campaigns c ON c.id = t.campaign_id
      WHERE c.card_slug = $1 ORDER BY t.position`,
    [CARD],
  )
  assert.deepEqual(
    rows.map((r) => r.source_stream_id),
    [
      'digital-governance',
      'finance-resources',
      'governance-representation',
      'institutional-structures',
    ],
  )
  assert.deepEqual(
    rows.map((r) => r.join_url),
    [
      'https://chat.whatsapp.com/Example000000000000009?mode=gi_t',
      'https://chat.whatsapp.com/Example000000000000010?mode=gi_t',
      'https://chat.whatsapp.com/Example000000000000011?mode=gi_t',
      'https://chat.whatsapp.com/Example000000000000012?mode=gi_t',
    ],
  )
  assert.deepEqual(
    rows.map((r) => r.docs),
    [3, 2, 2, 3],
  )
})

test('public card data shows counts only, never names', async () => {
  const { data } = await call('/api/taskforces/cards', null, undefined, 200)
  const card = data.cards[CARD]
  assert.equal(card.campaignKey, 'youngo-reforms')
  assert.equal(card.taskforces.length, 4)
  for (const tf of card.taskforces) {
    assert.equal(typeof tf.joinedCount, 'number')
    assert.equal('joined' in tf, false)
  }
  assert.doesNotMatch(JSON.stringify(data), /Synthetic|@|email|accountId/i)
})

test('joining requires a verified signed-in member', async () => {
  await call(`/api/member/taskforces/${TF}/join`, null, {}, 401)
  const locked = await hub.request(`/api/member/taskforces/${TF}/join`, {
    cookie: pending,
    body: {},
  })
  assert.notEqual(locked.response.status, 200)
  await call('/api/member/taskforces/no-such-taskforce/join', member, {}, 404)
})

test('join is idempotent per member and taskforce, and the member sees Joined', async () => {
  const first = await call(`/api/member/taskforces/${TF}/join`, member, {}, 200)
  assert.equal(first.data.joined, true)
  assert.match(first.data.joinUrl, /^https:\/\/chat\.whatsapp\.com\//)
  const again = await call(`/api/member/taskforces/${TF}/join`, member, {}, 200)
  assert.equal(again.data.joinedCount, 1)
  const { rows } = await hub.pool.query(
    `SELECT count(*)::int AS n, min(source) AS source FROM taskforce_memberships m
       JOIN taskforces t ON t.id = m.taskforce_id WHERE t.key = $1`,
    [TF],
  )
  assert.equal(rows[0].n, 1)
  assert.equal(rows[0].source, 'hub_join')

  const cards = await call(
    '/api/member/taskforces/cards',
    member,
    undefined,
    200,
  )
  const tf = cards.data.cards[CARD].taskforces.find((t) => t.key === TF)
  assert.equal(tf.joined, true)
  assert.equal(tf.joinedCount, 1)
  const other = await call(
    '/api/member/taskforces/cards',
    editor,
    undefined,
    200,
  )
  assert.equal(
    other.data.cards[CARD].taskforces.find((t) => t.key === TF).joined,
    false,
  )

  const mine = await call('/api/member/taskforces/mine', member, undefined, 200)
  assert.equal(mine.data.items.length, 1)
  assert.equal(mine.data.items[0].key, TF)
  const theirs = await call(
    '/api/member/taskforces/mine',
    editor,
    undefined,
    200,
  )
  assert.equal(theirs.data.items.length, 0)
})

test('leave and rejoin keep one row and update counts', async () => {
  await call(
    `/api/member/taskforces/${TF}/join`,
    editor,
    { source: 'hub_confirm' },
    200,
  )
  const left = await call(`/api/member/taskforces/${TF}/leave`, member, {}, 200)
  assert.equal(left.data.joined, false)
  assert.equal(left.data.joinedCount, 1)
  const leftAgain = await call(
    `/api/member/taskforces/${TF}/leave`,
    member,
    {},
    200,
  )
  assert.equal(leftAgain.data.joinedCount, 1)
  const cards = await call(
    '/api/member/taskforces/cards',
    member,
    undefined,
    200,
  )
  assert.equal(
    cards.data.cards[CARD].taskforces.find((t) => t.key === TF).joined,
    false,
  )
  const rejoin = await call(
    `/api/member/taskforces/${TF}/join`,
    member,
    {},
    200,
  )
  assert.equal(rejoin.data.joinedCount, 2)
  const { rows } = await hub.pool.query(
    `SELECT count(*)::int AS n FROM taskforce_memberships m
       JOIN taskforces t ON t.id = m.taskforce_id WHERE t.key = $1`,
    [TF],
  )
  assert.equal(rows[0].n, 2)
})

test('closed taskforces refuse new joins', async () => {
  await hub.pool.query(
    "UPDATE taskforces SET status='closed' WHERE key='reforms-institutional-structures'",
  )
  await call(
    '/api/member/taskforces/reforms-institutional-structures/join',
    member,
    {},
    409,
  )
  await hub.pool.query(
    "UPDATE taskforces SET status='open' WHERE key='reforms-institutional-structures'",
  )
})

test('admin listing and CSV are admins only', async () => {
  for (const path of [
    '/api/member/admin/taskforces',
    '/api/member/admin/taskforces/members',
    '/api/member/admin/taskforces/export.csv',
  ]) {
    await call(path, null, undefined, 401)
    await call(path, member, undefined, 403)
    await call(path, editor, undefined, 403)
  }
  const overview = await call(
    '/api/member/admin/taskforces',
    admin,
    undefined,
    200,
  )
  const campaign = overview.data.campaigns.find(
    (c) => c.key === 'youngo-reforms',
  )
  assert.equal(campaign.taskforces.find((t) => t.key === TF).activeCount, 2)

  const list = await call(
    `/api/member/admin/taskforces/members?taskforce=${TF}`,
    admin,
    undefined,
    200,
  )
  assert.equal(list.data.items.length, 2)
  assert.ok(list.data.items.every((m) => m.name && m.email && m.joined_at))
  assert.ok(list.data.items.some((m) => m.source === 'hub_confirm'))

  const csv = await fetch(
    `${hub.origin}/api/member/admin/taskforces/export.csv?campaign=youngo-reforms`,
    { headers: { Cookie: admin } },
  )
  assert.equal(csv.status, 200)
  assert.match(csv.headers.get('content-type'), /text\/csv/)
  assert.match(
    csv.headers.get('content-disposition'),
    /attachment; filename="taskforce-joins-youngo-reforms-/,
  )
  const text = await csv.text()
  const lines = text
    .replace(/^\ufeff/, '')
    .trim()
    .split('\r\n')
  assert.equal(
    lines[0],
    'Campaign,Taskforce key,Taskforce,Name,Email,Country,Status,Joined via Hub at (UTC),Left at (UTC),Source',
  )
  assert.equal(lines.length, 3)
  assert.match(
    lines[1],
    /^youngo-reforms,reforms-finance-resources,Finance and resources,Synthetic /,
  )
})
