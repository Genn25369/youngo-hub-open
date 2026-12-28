import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { startTestHub } from '../../scripts/ci/runtime.mjs'

// Starter set proposed for production review: research, education, funding.
const STARTER_SET = [
  'ipcc-interactive-atlas',
  'climate-climate-data-store-2aa7ddc5',
  'international-climate-negotiations-course',
  'nasa-climate-kids',
  'green-climate-fund',
  'asian-development-bank-climate',
]

let hub, reviewer, member
before(async () => {
  hub = await startTestHub()
  reviewer = await hub.login('operator')
  member = await hub.login('member')
})
after(async () => {
  if (hub) {
    try {
      await hub.pool.query(
        'DELETE FROM resource_issues WHERE resource_slug = ANY($1)',
        [STARTER_SET],
      )
      await hub.pool.query(
        'DELETE FROM resource_reviews WHERE resource_slug = ANY($1)',
        [STARTER_SET],
      )
    } finally {
      await hub.close()
    }
  }
})

const verified = (items) =>
  items.filter(
    (item) =>
      item.verification.status === 'verified' && !item.verification.openIssues,
  )

test('the existing review workflow verifies a starter set and the checked-only view fills', async () => {
  const before = (await hub.request('/api/resources')).data.items
  assert.equal(before.length, 110)
  assert.equal(
    verified(before).length,
    0,
    'staging starts with nothing checked',
  )
  const bySlug = new Map(before.map((item) => [item.slug, item]))
  for (const slug of STARTER_SET) {
    const item = bySlug.get(slug)
    assert.ok(item, slug)
    // Ordinary members cannot verify.
    const denied = await hub.request(`/api/member/resources/${slug}/verify`, {
      cookie: member,
      body: {
        fingerprint: item.fingerprint,
        status: 'verified',
        note: 'Synthetic staging check',
        checks: { link: true, description: true, tags: true },
      },
    })
    assert.equal(denied.response.status, 403)
    const { response, data } = await hub.request(
      `/api/member/resources/${slug}/verify`,
      {
        cookie: reviewer,
        body: {
          fingerprint: item.fingerprint,
          status: 'verified',
          ownerTeam: 'finance',
          reviewDays: 30,
          note: 'Staging starter set: destination, description and tags checked.',
          checks: { link: true, description: true, tags: true },
        },
      },
    )
    assert.equal(response.status, 200, JSON.stringify(data))
  }
  const afterItems = (await hub.request('/api/resources')).data.items
  const checked = verified(afterItems)
  assert.deepEqual(
    checked.map((item) => item.slug).sort(),
    [...STARTER_SET].sort(),
  )
  assert.ok(checked.every((item) => item.verification.checkedAt))
  const pathways = new Set(checked.map((item) => item.pathway))
  assert.deepEqual([...pathways].sort(), [
    'education',
    'investment',
    'research',
  ])

  assert.ok(
    checked.every(
      (i) =>
        i.verification.recheckAt &&
        !i.verification.recheckDue &&
        !('ownerTeam' in i.verification),
    ),
  )
  await hub.pool.query(
    "UPDATE resource_reviews SET reviewed_at=now()-interval '31 days' WHERE resource_slug=$1",
    [STARTER_SET[1]],
  )
  const queue = await hub.request('/api/member/resources/issues', {
    cookie: reviewer,
  })
  const due = queue.data.items.find(
    (i) => i.slug === STARTER_SET[1],
  ).verification
  assert.equal(due.ownerTeam, 'finance')
  assert.equal(due.reviewDays, 30)
  assert.equal(due.recheckDue, true)
  assert.equal(
    (await hub.request('/api/resources')).data.items.find(
      (i) => i.slug === STARTER_SET[1],
    ).verification.recheckDue,
    true,
  )
  // A member report moves one link to "needs attention".
  const report = await hub.request(
    `/api/member/resources/${STARTER_SET[0]}/issues`,
    {
      cookie: member,
      body: {
        kind: 'broken',
        detail: 'Synthetic staging report: link times out.',
      },
    },
  )
  assert.ok(
    [200, 201].includes(report.response.status),
    JSON.stringify(report.data),
  )
  const withIssue = (await hub.request('/api/resources')).data.items
  assert.equal(verified(withIssue).length, STARTER_SET.length - 1)
  assert.equal(
    withIssue.find((item) => item.slug === STARTER_SET[0]).verification
      .openIssues,
    1,
  )
})

test('digest preview is account-scoped, read only, and available before opting in', async () => {
  const path = '/api/member/notifications/digest-preview'
  const prefs = '/api/member/notifications/preferences'
  assert.equal((await hub.request(path)).response.status, 401)
  const before = await hub.request(prefs, { cookie: member })
  const count = async () =>
    (
      await hub.pool.query(
        'SELECT count(*) FROM notification_outbox WHERE account_id=$1',
        [hub.personas.member.id],
      )
    ).rows[0].count
  const total = await count()
  // The digest preview follows the groups the member joined.
  await hub.pool.query(
    `INSERT INTO wg_workspace_progress(account_id,wg_slug,status,role_in_wg)
     VALUES ($1,'finance','active','member') ON CONFLICT DO NOTHING`,
    [hub.personas.member.id],
  )
  const preview = await hub.request(path + '?wg=energy', { cookie: member })
  assert.equal(preview.response.status, 200)
  assert.match(preview.response.headers.get('cache-control'), /no-store/)
  assert.ok(preview.data.message.includes(hub.event.title))
  assert.deepEqual(preview.data.groups, ['Finance & Markets'])
  assert.ok(!JSON.stringify(preview.data).includes(hub.event.meetingUrl))
  assert.equal(await count(), total)
  assert.deepEqual(
    (await hub.request(prefs, { cookie: member })).data,
    before.data,
  )
  const patch = (body) =>
    hub.request(prefs, { cookie: member, method: 'PATCH', body })
  assert.equal(
    (
      await patch({
        email: { group_mail: false },
        digestHourUtc: 21,
        digestDay: 3,
        timezone: 'America/Bogota',
      })
    ).response.status,
    200,
  )
  await patch({ email: { digest: true } })
  const after = (await patch({ push: { group_mail: false } })).data.preferences
  assert.deepEqual(
    [
      after.email.digest,
      after.email.group_mail,
      after.push.group_mail,
      after.digestDay,
      after.digestHourUtc,
      after.timezone,
    ],
    [true, false, false, 3, 21, 'America/Bogota'],
  )
})
