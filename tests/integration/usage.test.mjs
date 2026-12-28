import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'

process.env.USAGE_INSIGHTS_ENABLED = 'true'
const { startTestHub } = await import('../../scripts/ci/runtime.mjs')

let hub, member, admin

before(async () => {
  hub = await startTestHub()
  await hub.pool.query('DELETE FROM usage_daily')
  member = await hub.login('member')
  admin = await hub.login('reviewer')
})

after(async () => {
  if (!hub) return
  try {
    await hub.pool.query('DELETE FROM usage_daily')
  } finally {
    await hub.close()
  }
})

const open = (page, cookie = member) =>
  hub.request('/api/member/usage/view', { cookie, body: { page } })

const totals = async (kind) =>
  Object.fromEntries(
    (
      await hub.pool.query('SELECT * FROM usage_daily WHERE kind = $1', [kind])
    ).rows.map((row) => [row.name, row]),
  )

// Actions are counted just after the response is sent.
async function waitForAction(name, total) {
  for (let i = 0; i < 40; i += 1) {
    const row = (await totals('action'))[name]
    if (row?.total >= total) return row
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return assert.fail(`${name} was not counted ${total} times`)
}

test('opening pages sets the last-active date once and counts opens', async () => {
  await hub.pool.query(
    "UPDATE hub_accounts SET created_at = now() - interval '40 days' WHERE id = $1",
    [hub.personas.member.id],
  )
  for (const page of ['home', 'home', 'calendar']) {
    const { response, data } = await open(page)
    assert.equal(response.status, 200)
    assert.deepEqual(data, { enabled: true })
  }
  await open('home', admin)
  const { rows } = await hub.pool.query(
    `SELECT last_active_on = (now() AT TIME ZONE 'UTC')::date AS today
       FROM hub_accounts WHERE id = $1`,
    [hub.personas.member.id],
  )
  assert.equal(rows[0].today, true)
  const active = await totals('active')
  assert.equal(active.returning.total, 1)
  assert.equal(active.new.total, 1)
  const views = await totals('view')
  assert.equal(views.home.total, 3)
  assert.equal(views.home.people, 2)
  assert.equal(views.calendar.people, 1)
})

test('unknown pages and signed-out visitors are refused', async () => {
  assert.equal((await open('/groups/finance')).response.status, 400)
  const signedOut = await hub.request('/api/member/usage/view', {
    body: { page: 'home' },
  })
  assert.equal(signedOut.response.status, 401)
})

test('actions are counted by route, with failures, and never by person', async () => {
  await hub.request('/api/auth/login', {
    body: { email: hub.personas.member.email, password: 'wrong' },
  })
  const login = await waitForAction('POST /auth/login', 3)
  assert.equal(login.failed, 1)
  await hub.request('/api/member/taskforces/no-such-taskforce/join', {
    cookie: member,
    body: {},
  })
  const join = await waitForAction('POST /member/taskforces/:key/join', 1)
  assert.equal(join.failed, 1)
  const { rows } = await hub.pool.query('SELECT * FROM usage_daily')
  const stored = JSON.stringify(rows)
  for (const { id, email } of Object.values(hub.personas)) {
    assert.equal(stored.includes(id), false)
    assert.equal(stored.includes(email), false)
  }
  assert.equal(stored.includes('no-such-taskforce'), false)
})

test('old totals are deleted when a new day starts', async () => {
  await hub.pool.query(
    `INSERT INTO usage_daily(day, kind, name, total)
     VALUES (current_date - 500, 'view', 'home', 9), (current_date - 100, 'view', 'home', 9)`,
  )
  await hub.pool.query(
    'UPDATE hub_accounts SET last_active_on = current_date - 3 WHERE id = $1',
    [hub.personas.member.id],
  )
  await open('home')
  const { rows } = await hub.pool.query(
    'SELECT count(*)::int AS n FROM usage_daily WHERE day < current_date - 90',
  )
  assert.equal(rows[0].n, 1)
})

test('only admins can read usage, and the date stays out of member data', async () => {
  const denied = await hub.request('/api/member/admin/usage', {
    cookie: member,
  })
  assert.equal(denied.response.status, 403)
  const { response, data } = await hub.request(
    '/api/member/admin/usage?days=7',
    {
      cookie: admin,
    },
  )
  assert.equal(response.status, 200)
  assert.equal(data.period, 7)
  assert.ok(data.accounts.activeToday >= 2)
  assert.equal(data.daily.length, 1)
  assert.equal(data.pages[0].label, 'Home')
  assert.ok(data.actions.some((a) => a.label === 'Join a taskforce'))

  const accounts = await hub.request(
    `/api/member/admin/accounts?sort=recent_active&search=${encodeURIComponent(hub.personas.member.email)}`,
    { cookie: admin },
  )
  assert.match(accounts.data.items[0].lastActiveOn, /^\d{4}-\d\d-\d\d$/)
  const me = await hub.request('/api/auth/me', { cookie: member })
  assert.equal(JSON.stringify(me.data).includes('lastActiveOn'), false)
})
