import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { startTestHub } from '../../scripts/ci/runtime.mjs'
import { QUIZ } from '../../server/lib/membershipCourse.js'

let hub, member, operator, reviewer, contact, editor
before(async () => {
  hub = await startTestHub()
  ;[member, operator, reviewer, contact, editor] = await Promise.all(
    ['member', 'operator', 'reviewer', 'contact', 'editor'].map((name) =>
      hub.login(name),
    ),
  )
})
after(async () => {
  await hub?.close()
})

test('production HTTP contracts deny anonymous and cross-scope member access', async () => {
  for (const path of [
    '/api/member/access',
    '/api/member/content',
    '/api/member/agent/keys',
    '/api/member/mail/drafts',
  ]) {
    assert.equal((await hub.request(path)).response.status, 401, path)
  }
  assert.equal(
    (await hub.request('/api/member/content', { cookie: member })).response
      .status,
    403,
  )
  const payload = {
    title: 'Synthetic draft',
    message: 'Synthetic message for a disposable test.',
    scope: { type: 'working_group', wgSlug: 'oceans' },
  }
  const denied = await hub.request('/api/member/mail/drafts', {
    cookie: contact,
    body: payload,
  })
  assert.equal(denied.response.status, 403)
  assert.equal(denied.data.error.code, 'scope_forbidden')
})

test('membership course completion persists without granting active membership', async () => {
  const cookie = await hub.login('pending')
  const { data: course } = await hub.request('/api/member/course', { cookie })
  const answers = Object.fromEntries(QUIZ.map((q) => [q.id, q.correct]))
  const accountId = hub.personas.pending.id
  for (const target of [undefined, hub.personas.member.id]) {
    const rejected = await hub.request('/api/member/course/submit', {
      cookie,
      body: { answers, revision: course.revision, accountId: target },
    })
    assert.equal(rejected.response.status, 409)
    assert.equal(rejected.data.error.code, 'course_account_changed')
    const { data } = await hub.request('/api/auth/me', { cookie })
    assert.equal(data.account.isVerified, false)
  }
  for (const revision of [undefined, 'stale-course-revision']) {
    const rejected = await hub.request('/api/member/course/submit', {
      cookie,
      body: { answers, revision, accountId },
    })
    assert.equal(rejected.response.status, 409)
    assert.equal(rejected.data.error.code, 'course_changed')
    const { data } = await hub.request('/api/auth/me', { cookie })
    assert.equal(data.account.isVerified, false)
  }
  const result = await hub.request('/api/member/course/submit', {
    cookie,
    body: { answers, revision: course.revision, accountId },
  })
  assert.equal(result.response.status, 200, result.data.error?.message)
  const { data } = await hub.request('/api/auth/me', { cookie })
  assert.equal(data.account.membershipStatus, 'awaiting_onboarding')
  assert.equal(data.account.constituencyWorkStatus, 'pending_onboarding')
})

test('reviewed content becomes public only after a separate authorised publication', async () => {
  const payload = { ...hub.event, slug: `synthetic-reviewed-${randomUUID()}` }
  const created = await hub.request('/api/member/content/drafts', {
    cookie: editor,
    body: { contentType: 'event', payload },
  })
  assert.equal(created.response.status, 201, created.data.error?.message)
  const id = created.data.item.id
  assert.equal(
    (await hub.request(`/api/events/${payload.slug}`)).response.status,
    404,
  )
  assert.equal(
    (
      await hub.request(`/api/member/content/drafts/${id}/submit`, {
        cookie: editor,
        body: {},
      })
    ).response.status,
    200,
  )
  const review = await hub.request(`/api/member/content/drafts/${id}/review`, {
    cookie: operator,
    body: { decision: 'approve', note: 'Synthetic test review.' },
  })
  assert.equal(review.response.status, 200, review.data.error?.message)
  assert.equal(
    (
      await hub.request(`/api/member/content/drafts/${id}/publish`, {
        cookie: editor,
        body: {},
      })
    ).response.status,
    403,
  )
  const published = await hub.request(
    `/api/member/content/drafts/${id}/publish`,
    { cookie: operator, body: {} },
  )
  assert.equal(published.response.status, 200, published.data.error?.message)
  assert.equal(
    (await hub.request(`/api/events/${payload.slug}`)).response.status,
    200,
  )
})

test('Intelligence preserves citations, public-query fingerprints and independent note review', async () => {
  const query = `finance synthetic ${randomUUID()}`
  const publicResult = await hub.request('/api/intelligence/public/query', {
    body: { query },
  })
  assert.equal(publicResult.response.status, 200)
  assert.ok(publicResult.data.evidence.some((e) => e.title === hub.event.title))
  const logged = await hub.pool.query(
    "SELECT query_text FROM intelligence_queries WHERE audience='public' ORDER BY created_at DESC LIMIT 1",
  )
  assert.match(logged.rows[0].query_text, /^\[public-query:[a-f0-9]+\]$/)
  assert.ok(!logged.rows[0].query_text.includes(query))
  const result = await hub.request('/api/intelligence/query', {
    cookie: member,
    body: { query: 'finance synthetic' },
  })
  assert.equal(result.response.status, 200)
  assert.ok(result.data.synthesis.citations.length > 0)
  assert.ok(result.data.synthesis.caveat)
  const body = {
    action: 'save_research_note',
    title: 'Synthetic research note',
    body: 'Verify the synthetic cited source.',
    citations: result.data.synthesis.citations.map((c) => c.evidenceId),
  }
  assert.equal(
    (
      await hub.request('/api/intelligence/writebacks', {
        cookie: operator,
        body,
      })
    ).response.status,
    400,
  )
  const headers = { 'Idempotency-Key': randomUUID() }
  const created = await hub.request('/api/intelligence/writebacks', {
    cookie: operator,
    body,
    headers,
  })
  assert.equal(created.response.status, 201, created.data.error?.message)
  const id = created.data.item.id
  const replay = await hub.request('/api/intelligence/writebacks', {
    cookie: operator,
    body,
    headers,
  })
  assert.equal(replay.data.item.id, id)
  assert.equal(
    (
      await hub.request(`/api/intelligence/writebacks/${id}/approve`, {
        cookie: operator,
        body: { reason: 'Synthetic' },
      })
    ).response.status,
    409,
  )
  assert.equal(
    (
      await hub.request(`/api/intelligence/writebacks/${id}/apply`, {
        cookie: reviewer,
        body: {},
      })
    ).response.status,
    409,
  )
  assert.equal(
    (
      await hub.request(`/api/intelligence/writebacks/${id}/approve`, {
        cookie: reviewer,
        body: { reason: 'Synthetic review' },
      })
    ).response.status,
    200,
  )
  assert.equal(
    (
      await hub.request(`/api/intelligence/writebacks/${id}/apply`, {
        cookie: operator,
        body: {},
      })
    ).response.status,
    200,
  )
})

test('personal keys are hashed, cannot replace browser sessions, and revoke immediately', async () => {
  const created = await hub.request('/api/member/agent/keys', {
    cookie: operator,
    body: { currentPassword: hub.personas.operator.password },
  })
  assert.equal(created.response.status, 201, created.data.error?.message)
  const secret = created.data.key
  assert.ok(secret)
  const rows = await hub.pool.query(
    'SELECT id,token_hash FROM agent_keys WHERE account_id=$1 ORDER BY created_at DESC',
    [hub.personas.operator.id],
  )
  assert.notEqual(rows.rows[0].token_hash, secret)
  assert.equal(
    (
      await hub.request('/api/auth/me', {
        headers: { Authorization: `Bearer ${secret}` },
      })
    ).response.status,
    401,
  )
  const headers = {
    Authorization: `Bearer ${hub.gatewayToken}`,
    'x-youngo-key': secret,
  }
  assert.equal(
    (
      await hub.request('/api/agent/v1/call', {
        headers,
        body: { tool: 'whoami' },
      })
    ).response.status,
    200,
  )
  const revoked = await hub.request(
    `/api/member/agent/keys/${rows.rows[0].id}/revoke`,
    {
      cookie: operator,
      body: { currentPassword: hub.personas.operator.password },
    },
  )
  assert.equal(revoked.response.status, 200)
  assert.equal(
    (
      await hub.request('/api/agent/v1/call', {
        headers,
        body: { tool: 'whoami' },
      })
    ).response.status,
    401,
  )
})

test('mail drafts persist with author ownership and never enqueue during draft creation', async () => {
  const created = await hub.request('/api/member/mail/drafts', {
    cookie: contact,
    body: {
      title: 'Synthetic finance draft',
      message: 'A synthetic message awaiting human action.',
      scope: { type: 'working_group', wgSlug: 'finance' },
    },
  })
  assert.equal(created.response.status, 201, created.data.error?.message)
  const draft = created.data
  assert.equal(draft.status, 'draft')
  const denied = await hub.request(`/api/member/mail/drafts/${draft.id}`, {
    method: 'PATCH',
    cookie: reviewer,
    body: {
      title: 'Overwrite denied',
      message: 'Another account must not edit this draft.',
      scope: { type: 'constituency' },
    },
  })
  assert.ok([403, 404].includes(denied.response.status))
  const stored = await hub.pool.query(
    'SELECT title,status FROM mail_drafts WHERE id=$1',
    [draft.id],
  )
  assert.equal(stored.rows[0].title, 'Synthetic finance draft')
  assert.equal(stored.rows[0].status, 'draft')
  assert.equal(
    (
      await hub.pool.query(
        'SELECT count(*)::integer AS count FROM notification_outbox WHERE source_id=$1',
        [draft.id],
      )
    ).rows[0].count,
    0,
  )
})
