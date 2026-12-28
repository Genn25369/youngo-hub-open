import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { startTestHub } from '../../scripts/ci/runtime.mjs'

let hub, contact, reviewer, member
const PRIVATE =
  /Member-only fixture|Draft fixture|Pending fixture|Expired fixture|Distant fixture|review note/i

before(async () => {
  hub = await startTestHub()
  // The finance contact also becomes a Contact Point of the pilot group.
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

const inDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString()
const action = (title, extra = {}) => ({
  title,
  sourceUrl: 'https://unfccc.int/fixture-source',
  deadlineAt: inDays(3),
  deadlineZone: 'Europe/Berlin',
  ownerTeam: 'Women & Gender policy team',
  nextActionUrl: 'https://example.invalid/fixture-action',
  nextActionLabel: 'Send inputs',
  visibility: 'public',
  ...extra,
})

async function call(path, cookie, body, expected, method) {
  const result = await hub.request(path, { cookie, body, method })
  assert.equal(result.response.status, expected, JSON.stringify(result.data))
  return result.data
}

test('private, draft, member-only and unreviewed actions never reach the public response', async () => {
  const empty = await call('/api/this-week', null, null, 200)
  assert.deepEqual(empty.items, [])
  assert.equal(empty.pilotWorkingGroup.slug, 'gender')

  const { item: pub } = await call(
    '/api/member/public-actions/gender',
    contact,
    action('Public fixture'),
    201,
  )
  assert.equal(pub.status, 'pending_review')
  const { item: priv } = await call(
    '/api/member/public-actions/gender',
    contact,
    action('Member-only fixture', { visibility: 'member' }),
    201,
  )
  await call(
    '/api/member/public-actions/gender',
    contact,
    action('Draft fixture', { draft: true }),
    201,
  )
  await call(
    '/api/member/public-actions/gender',
    contact,
    action('Pending fixture'),
    201,
  )
  const { item: distant } = await call(
    '/api/member/public-actions/gender',
    contact,
    action('Distant fixture', { deadlineAt: inDays(12) }),
    201,
  )

  // Not in the pilot group, and not a reviewer.
  await call(
    '/api/member/public-actions/finance',
    contact,
    action('Finance fixture'),
    404,
  )
  await call(
    `/api/member/public-actions/review/${pub.id}`,
    contact,
    {
      decision: 'publish',
      note: 'Checked my own',
      expectedVersion: pub.version,
    },
    403,
  )
  await call(
    '/api/member/public-actions/gender',
    member,
    action('Member fixture'),
    403,
  )

  // Nothing is public before review.
  assert.deepEqual((await call('/api/this-week', null, null, 200)).items, [])

  const note = 'Checked official source, deadline and visibility (review note).'
  await call(
    `/api/member/public-actions/review/${pub.id}`,
    reviewer,
    { decision: 'publish', note, expectedVersion: pub.version },
    200,
  )
  await call(
    `/api/member/public-actions/review/${priv.id}`,
    reviewer,
    { decision: 'publish', note, expectedVersion: priv.version },
    200,
  )
  await call(
    `/api/member/public-actions/review/${distant.id}`,
    reviewer,
    { decision: 'publish', note, expectedVersion: distant.version },
    200,
  )
  // An open action whose deadline passed (inserted directly, as if it aged).
  await hub.pool.query(
    `INSERT INTO public_actions(wg_slug,title,source_url,deadline_at,deadline_zone,owner_team,next_action_url,status,visibility,created_by,reviewed_by,reviewed_at)
     VALUES('gender','Expired fixture','https://unfccc.int/x',now()-interval '1 hour','UTC','Policy team','https://example.invalid/x','open','public',$1,$2,now()-interval '2 days')`,
    [hub.personas.contact.id, hub.personas.reviewer.id],
  )

  for (const cookie of [null, member]) {
    const { response, data } = await hub.request('/api/this-week', { cookie })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(
      data.items.map((item) => item.title),
      ['Public fixture'],
    )
    const raw = JSON.stringify(data)
    assert.doesNotMatch(raw, PRIVATE)
    assert.doesNotMatch(raw, new RegExp(hub.personas.contact.id))
    assert.doesNotMatch(raw, new RegExp(hub.personas.reviewer.id))
    assert.deepEqual(Object.keys(data.items[0]).sort(), [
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
    ])
    assert.equal(data.items[0].deadlineZone, 'Europe/Berlin')
  }

  // Editing a published action sends it back to review and off public pages.
  const list = await call(
    '/api/member/public-actions/gender',
    contact,
    null,
    200,
  )
  const live = list.items.find((item) => item.title === 'Public fixture')
  assert.equal(live.status, 'open')
  const { item: edited } = await call(
    `/api/member/public-actions/gender/${live.id}`,
    contact,
    {
      ...action('Public fixture'),
      deadlineAt: inDays(2),
      expectedVersion: live.version,
    },
    200,
    'PATCH',
  )
  assert.equal(edited.status, 'pending_review')
  assert.equal(edited.reviewedAt, null)
  assert.deepEqual((await call('/api/this-week', null, null, 200)).items, [])
})

test('signed-out submissions responses carry no drafts, internal states or draft links', async () => {
  for (const state of ['open', 'archive']) {
    const anon = await call(`/api/submissions?state=${state}`, null, null, 200)
    for (const item of anon.items) {
      assert.ok(
        ['open', 'submitted', 'archived'].includes(item.status),
        item.status,
      )
      if (state === 'open') assert.equal(item.status, 'open')
      assert.equal('draftUrl' in item, false)
      assert.equal('contributeNote' in item, false)
    }
    const signedIn = await call(
      `/api/submissions?state=${state}`,
      member,
      null,
      200,
    )
    assert.ok(signedIn.items.length >= anon.items.length)
  }
  const anon = await call('/api/submissions', null, null, 200)
  if (anon.items[0]) {
    const one = await call(
      `/api/submissions/${anon.items[0].slug}`,
      null,
      null,
      200,
    )
    assert.equal('draftUrl' in one, false)
  }
})
