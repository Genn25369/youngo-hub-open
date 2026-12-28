import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { startTestHub } from '../../scripts/ci/runtime.mjs'

// The /2027 pages were removed on 18 December 2026. The API still runs, so its
// rules are checked here without a page.
const api = '/api/member/youngo-2027'
let hub, operator, member, originalCycle
const callIds = []

before(async () => {
  hub = await startTestHub()
  const { rows } = await hub.pool.query(
    "SELECT id, phase, preview_mode, opens_at, closes_at, published_at, workplan_url FROM consult_cycles WHERE slug='youngo-2027'",
  )
  originalCycle = rows[0]
  await hub.pool.query(
    "UPDATE consult_cycles SET phase='open', preview_mode=false, opens_at=NULL, closes_at=NULL, published_at=NULL, workplan_url='' WHERE id=$1",
    [originalCycle.id],
  )
  operator = await hub.login('operator')
  member = await hub.login('member')
})

after(async () => {
  if (!hub) return
  try {
    await hub.pool.query(
      'DELETE FROM consult_calls WHERE id = ANY($1::uuid[])',
      [callIds],
    )
    if (originalCycle)
      await hub.pool.query(
        'UPDATE consult_cycles SET phase=$2, preview_mode=$3, opens_at=$4, closes_at=$5, published_at=$6, workplan_url=$7 WHERE id=$1',
        [
          originalCycle.id,
          originalCycle.phase,
          originalCycle.preview_mode,
          originalCycle.opens_at,
          originalCycle.closes_at,
          originalCycle.published_at,
          originalCycle.workplan_url,
        ],
      )
  } finally {
    await hub.close()
  }
})

async function seedCall(title, start) {
  const { response, data } = await hub.request(api + '/calls', {
    cookie: operator,
    body: {
      title,
      startsAt: new Date(start).toISOString(),
      durationMin: 90,
      timeConfirmed: true,
      meetingUrl: 'https://meet.example.invalid/consultation',
      notesUrl: 'https://docs.example.invalid/consultation',
    },
  })
  assert.equal(response.status, 201, data.error?.message)
  const { id } = data.calls.find((call) => call.title === title)
  callIds.push(id)
  return id
}

const patchCycle = (body) =>
  hub.request(api + '/cycle', {
    cookie: operator,
    method: 'PATCH',
    body: { reason: 'Verify the consultation rules', ...body },
  })

test('members can answer an upcoming call but not one that has ended', async () => {
  const upcoming = await seedCall(
    'Synthetic upcoming consultation call',
    Date.now() + 86_400_000,
  )
  const ended = await seedCall(
    'Synthetic ended consultation call',
    Date.now() - 7_200_000,
  )
  const rsvp = (id, method) =>
    hub.request(`${api}/calls/${id}/rsvp`, { cookie: member, method })
  assert.equal((await rsvp(upcoming, 'PUT')).response.status, 200)
  for (const method of ['PUT', 'DELETE']) {
    const { response, data } = await rsvp(ended, method)
    assert.equal(response.status, 409, method)
    assert.equal(data.error.code, 'call_ended', method)
  }
})

test('the consultation cannot close before it opens', async () => {
  const { response, data } = await patchCycle({
    opensAt: '2026-12-06T10:00:00Z',
    closesAt: '2026-12-06T09:00:00Z',
  })
  assert.equal(response.status, 400)
  assert.ok(data.error.fields.closesAt)
  const { cycle } = (await hub.request('/api/youngo-2027')).data
  assert.equal(cycle.opensAt, null)
  assert.equal(cycle.closesAt, null)
})

test('publishing needs a public workplan link, which visitors can then see', async () => {
  const workplanUrl = 'https://docs.example.invalid/public-workplan'
  const visible = async () => (await hub.request('/api/youngo-2027')).data.cycle
  for (const url of [
    '',
    'https://',
    'https://user:pass@docs.example.invalid/workplan',
    'https:///docs.example.invalid/workplan',
    'https://docs.example.invalid/' + 'x'.repeat(500),
  ]) {
    const { response, data } = await patchCycle({
      phase: 'published',
      workplanUrl: url,
    })
    assert.equal(response.status, 400, url.slice(0, 60))
    assert.ok(data.error.fields.workplanUrl)
  }
  const before = await visible()
  assert.equal(before.phase, 'open')
  assert.equal(before.workplanUrl, '')
  assert.equal(before.publishedAt, null)

  const published = await patchCycle({ phase: 'published', workplanUrl })
  assert.equal(published.response.status, 200)
  const cleared = await patchCycle({ workplanUrl: '' })
  assert.equal(cleared.response.status, 400)
  const cycle = await visible()
  assert.equal(cycle.phase, 'published')
  assert.equal(cycle.workplanUrl, workplanUrl)
  assert.ok(cycle.publishedAt)
})
