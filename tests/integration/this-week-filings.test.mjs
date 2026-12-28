import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { startTestHub } from '../../scripts/ci/runtime.mjs'
import { listThisWeek } from '../../server/lib/publicActions.js'
import { UNFCCC_FILINGS } from '../../shared/unfcccFilings.js'

let hub, contact, reviewer, member
const KEYS = [
  'deadlineAt',
  'deadlineZone',
  'nextActionLabel',
  'nextActionUrl',
  'ownerTeam',
  'sourceHost',
  'sourceLabel',
  'sourceUrl',
  'title',
  'workingGroup',
]
const DAY = 86_400_000

before(async () => {
  hub = await startTestHub()
  await hub.pool.query(
    `INSERT INTO account_assignments(account_id,scope_type,scope_id,role,status)
     VALUES($1,'working_group','gender','contact','active')`,
    [hub.personas.contact.id],
  )
  contact = await hub.login('contact')
  reviewer = await hub.login('reviewer')
  member = await hub.login('member')
})
after(async () => {
  if (hub) {
    try {
      await hub.pool.query('DELETE FROM public_actions WHERE created_by=$1', [
        hub.personas.contact.id,
      ])
    } finally {
      await hub.close()
    }
  }
})

const inDays = (days) => new Date(Date.now() + days * DAY).toISOString()
async function publish(title, extra = {}) {
  const created = await hub.request('/api/member/public-actions/gender', {
    cookie: contact,
    body: {
      title,
      sourceUrl: 'https://unfccc.int/fixture-source',
      deadlineAt: inDays(3),
      deadlineZone: 'Europe/Berlin',
      ownerTeam: 'Women & Gender policy team',
      nextActionUrl: 'https://example.invalid/fixture-action',
      nextActionLabel: 'Send inputs',
      visibility: 'public',
      ...extra,
    },
  })
  assert.equal(created.response.status, 201, JSON.stringify(created.data))
  if (extra.draft) return created.data.item
  const reviewed = await hub.request(
    `/api/member/public-actions/review/${created.data.item.id}`,
    {
      cookie: reviewer,
      body: {
        decision: 'publish',
        note: 'Checked official source, deadline and visibility.',
        expectedVersion: created.data.item.version,
      },
    },
  )
  assert.equal(reviewed.response.status, 200, JSON.stringify(reviewed.data))
  return reviewed.data.item
}

test('curated filings follow the This week rules on the server', async () => {
  // Real clock, real catalogue: nothing curated closes within 7 days today,
  // and the public endpoint lists no filing.
  const today = await hub.request('/api/this-week')
  assert.equal(today.response.status, 200)
  const titles = new Set(UNFCCC_FILINGS.map((f) => f.title))
  assert.ok(today.data.items.every((item) => !titles.has(item.title)))

  // Server clock moved to 17 Jan 2027: the SCF Forum filing (22 Jan) is due
  // within 7 days and appears, labelled with its official source.
  const jan = await listThisWeek({ now: Date.parse('2027-01-17T00:00:00Z') })
  const scf = jan.items.find(
    (item) => item.title === '2027 SCF Forum views close',
  )
  assert.ok(scf, JSON.stringify(jan.items))
  assert.equal(scf.sourceLabel, 'UNFCCC documents (unfccc.int)')
  assert.equal(scf.ownerTeam, 'Finance & Markets, Technology')
  assert.equal(scf.deadlineZone, 'Europe/Berlin')
  assert.deepEqual(Object.keys(scf).sort(), KEYS)

  // 21 Feb 2027: the next filings close on 27–28 Feb, more than 7 days out.
  const feb = await listThisWeek({ now: Date.parse('2027-02-19T00:00:00Z') })
  assert.deepEqual(feb.items, [])

  // 23 Feb 2027: open filings appear; filings marked "not open yet" do not.
  const late = await listThisWeek({ now: Date.parse('2027-02-23T00:00:00Z') })
  const lateTitles = late.items.map((item) => item.title)
  assert.ok(lateTitles.includes('Global stocktake inputs close'))
  assert.ok(!lateTitles.includes('Finance work programme views close'))
  assert.ok(!lateTitles.includes('Veredas Dialogue organization views close'))
  assert.ok(late.items.length <= 3)

  // After a filing's portal close it is gone.
  const afterClose = await listThisWeek({
    now: Date.parse('2027-01-23T00:00:00Z'),
  })
  assert.ok(
    !afterClose.items.some(
      (item) => item.title === '2027 SCF Forum views close',
    ),
  )
})

test('filings merge with Hub-reviewed actions; drafts and member-only never appear', async () => {
  await publish('Merge fixture public', { deadlineAt: inDays(2) })
  await publish('PRIVATE member-only merge fixture', { visibility: 'member' })
  await publish('PRIVATE draft merge fixture', { draft: true })
  const created = await hub.request('/api/member/public-actions/gender', {
    cookie: contact,
    body: {
      title: 'PRIVATE pending merge fixture',
      sourceUrl: 'https://unfccc.int/fixture-source',
      deadlineAt: inDays(3),
      deadlineZone: 'Europe/Berlin',
      ownerTeam: 'Women & Gender policy team',
      nextActionUrl: 'https://example.invalid/fixture-action',
      visibility: 'public',
    },
  })
  assert.equal(created.response.status, 201)

  for (const cookie of [null, member]) {
    const { response, data } = await hub.request('/api/this-week', { cookie })
    assert.equal(response.status, 200)
    assert.ok(data.items.some((item) => item.title === 'Merge fixture public'))
    assert.doesNotMatch(JSON.stringify(data), /PRIVATE/)
    assert.ok(data.items.length <= 3)
    for (const item of data.items)
      assert.deepEqual(Object.keys(item).sort(), KEYS)
  }

  // Server clock at 17 Jan 2027: Hub actions due "in 2 days" from today are
  // long past, so only the curated SCF filing remains.
  const jan = await listThisWeek({ now: Date.parse('2027-01-17T00:00:00Z') })
  assert.deepEqual(
    jan.items.map((item) => item.title),
    ['2027 SCF Forum views close'],
  )

  const anon = await hub.request('/api/submissions')
  assert.doesNotMatch(
    JSON.stringify(anon.data),
    /draftUrl|contributeNote|PRIVATE/,
  )
})
