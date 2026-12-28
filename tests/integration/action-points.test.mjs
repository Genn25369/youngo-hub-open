import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { startTestHub } from '../../scripts/ci/runtime.mjs'

let hub, member, contact, pending

const RUN = Date.now()

async function publish(type, key, payload) {
  key = key + '-' + RUN
  payload = { ...payload, slug: key }
  const rev = await hub.pool.query(
    "INSERT INTO hub_content_revisions(content_type,content_key,payload,status,created_by) VALUES($1,$2,$3,'published',$4) RETURNING id",
    [type, key, payload, hub.personas.operator.id],
  )
  await hub.pool.query(
    'INSERT INTO hub_content_publications(content_type,content_key,payload,revision_id,published_by) VALUES($1,$2,$3,$4,$5)',
    [type, key, payload, rev.rows[0].id, hub.personas.operator.id],
  )
}

before(async () => {
  hub = await startTestHub()
  member = await hub.login('member')
  contact = await hub.login('contact')
  pending = await hub.login('pending')
  const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString()
  await publish('announcement', 'ap-open-call-structured', {
    slug: 'ap-open-call-structured',
    title: 'Call for Contact Points: structured',
    body: 'Apply now.',
    ctaDeadlineAt: inDays(5),
    ctaUrl: 'https://example.org/structured',
    ctaLabel: 'Apply',
  })
  await publish('announcement', 'ap-open-call-text', {
    slug: 'ap-open-call-text',
    title: 'Call for applications: text only',
    body: 'Deadline: 30 December 2099, 23:59 CET\nApply here: https://forms.gle/Ex000026',
  })
  await publish('announcement', 'ap-closed-call', {
    slug: 'ap-closed-call',
    title: 'Call for applications: closed',
    body: 'Closed.',
    ctaDeadlineAt: inDays(-2),
  })
  const body = 'ap-body-' + Date.now()
  await hub.pool.query(
    "INSERT INTO platform_bodies(id,name,kind) VALUES($1,'AP team','operational_team')",
    [body],
  )
  await hub.pool.query(
    "INSERT INTO platform_tasks(body_id,title,owner_id,due_at,status,created_by) VALUES($1,'Contact task',$2,now()+interval '3 days','open',$2)",
    [body, hub.personas.contact.id],
  )
  await hub.pool.query(
    "INSERT INTO constituency_role_claims(account_id,kind,title,body_slug,body_label,origin,status,confirmed_at) VALUES($1,'liaison','AP liaison',$2,'AP team','body_request','confirmed',now())",
    [hub.personas.contact.id, body],
  )
  hub.apBody = body
})

after(async () => {
  if (!hub) return
  await hub.pool.query('DELETE FROM platform_tasks WHERE body_id=$1', [
    hub.apBody,
  ])
  await hub.pool.query(
    'DELETE FROM constituency_role_claims WHERE body_slug=$1',
    [hub.apBody],
  )
  await hub.close()
})

test('signed-out visitors are refused action points', async () => {
  const { response } = await hub.request('/api/member/action-points')
  assert.equal(response.status, 401)
})

test('a member sees open calls, with deadlines from fields or text, and not closed calls', async () => {
  const { response, data } = await hub.request('/api/member/action-points', {
    cookie: member,
  })
  assert.equal(response.status, 200, JSON.stringify(data))
  const slugs = data.calls.map((c) => c.slug)
  assert.ok(slugs.some((s) => s.startsWith('ap-open-call-structured')))
  assert.ok(slugs.some((s) => s.startsWith('ap-open-call-text')))
  assert.ok(!slugs.some((s) => s.startsWith('ap-closed-call')))
  const text = data.calls.find((c) => c.slug.startsWith('ap-open-call-text'))
  assert.equal(text.deadlineSource, 'text')
  assert.equal(text.applyUrl, 'https://forms.gle/Ex000026')
  assert.ok(
    data.dueSoon.some((d) => d.slug.startsWith('ap-open-call-structured')),
  )
  assert.ok(Array.isArray(data.setup.items))
})

test('a member only sees their own team tasks and set-up state', async () => {
  const a = (await hub.request('/api/member/action-points', { cookie: member }))
    .data
  const b = (
    await hub.request('/api/member/action-points', { cookie: contact })
  ).data
  assert.ok(!a.tasks.some((t) => t.title === 'Contact task'))
  assert.ok(b.tasks.some((t) => t.title === 'Contact task'))
  assert.ok(!JSON.stringify(a).includes(hub.personas.contact.id))
})

test('a pending member sees their course step under onboarding', async () => {
  const { response, data } = await hub.request('/api/member/action-points', {
    cookie: pending,
  })
  assert.equal(response.status, 200)
  assert.ok(data.onboarding.some((o) => o.id === 'course'))
})
