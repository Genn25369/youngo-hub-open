import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { startTestHub } from '../../scripts/ci/runtime.mjs'
import { PUBLIC_PAGE_DEFAULTS } from '../../shared/publicPages.js'

let hub, editor, publisher
before(async () => {
  hub = await startTestHub()
  editor = await hub.login('editor')
  publisher = await hub.login('operator')
})
after(async () => {
  if (hub) {
    try {
      await hub.pool.query(
        "DELETE FROM hub_content_publications WHERE content_type='page' AND revision_id IN (SELECT id FROM hub_content_revisions WHERE created_by=$1)",
        [hub.personas.editor.id],
      )
      await hub.pool.query(
        "DELETE FROM hub_content_revisions WHERE content_type='page' AND created_by=$1",
        [hub.personas.editor.id],
      )
    } finally {
      await hub.close()
    }
  }
})
async function request(path, cookie, body, expected = 200) {
  const result = await hub.request(path, { cookie, body })
  assert.equal(result.response.status, expected, JSON.stringify(result.data))
  return result.data
}
async function candidate(payload) {
  const { item: draft } = await request(
    '/api/member/content/drafts',
    editor,
    { contentType: 'page', payload },
    201,
  )
  const { item: submitted } = await request(
    `/api/member/content/drafts/${draft.id}/submit`,
    editor,
    { expectedVersion: draft.version },
  )
  const { item: approved } = await request(
    `/api/member/content/drafts/${draft.id}/review`,
    publisher,
    { decision: 'approve', expectedVersion: submitted.version },
  )
  return approved
}

test('public pages require independent exact-version review and hide private workflow metadata', async () => {
  const baseline = (await hub.request('/api/pages/faq')).data
  assert.equal(baseline.state, 'baseline')
  await request(
    '/api/member/content/drafts',
    editor,
    {
      contentType: 'page',
      payload: {
        ...PUBLIC_PAGE_DEFAULTS.faq,
        email: 'private@example.invalid',
      },
    },
    400,
  )
  const payload = {
    ...PUBLIC_PAGE_DEFAULTS.faq,
    title: 'Synthetic reviewed FAQ',
  }
  const { item: draft } = await request(
    '/api/member/content/drafts',
    editor,
    { contentType: 'page', payload },
    201,
  )
  assert.equal(
    (await hub.request('/api/pages/faq')).data.document.title,
    baseline.document.title,
  )
  await request(
    `/api/member/content/drafts/${draft.id}/submit`,
    editor,
    {},
    400,
  )
  const { item: submitted } = await request(
    `/api/member/content/drafts/${draft.id}/submit`,
    editor,
    { expectedVersion: draft.version },
  )
  await request(
    `/api/member/content/drafts/${draft.id}/review`,
    editor,
    { decision: 'approve', expectedVersion: submitted.version },
    403,
  )
  await request(
    `/api/member/content/drafts/${draft.id}/review`,
    publisher,
    { decision: 'approve', expectedVersion: draft.version },
    409,
  )
  const { item: changes } = await request(
    `/api/member/content/drafts/${draft.id}/review`,
    publisher,
    {
      decision: 'request_changes',
      note: 'Retain the source credits.',
      expectedVersion: submitted.version,
    },
  )
  const updated = await hub.request(`/api/member/content/drafts/${draft.id}`, {
    method: 'PATCH',
    cookie: editor,
    body: { payload, expectedVersion: changes.version },
  })
  assert.equal(updated.response.status, 200)
  const { item: resubmitted } = await request(
    `/api/member/content/drafts/${draft.id}/submit`,
    editor,
    { expectedVersion: updated.data.item.version },
  )
  await request(
    `/api/member/content/drafts/${draft.id}/review`,
    publisher,
    { decision: 'approve', expectedVersion: submitted.version },
    409,
  )
  const { item: approved } = await request(
    `/api/member/content/drafts/${draft.id}/review`,
    publisher,
    { decision: 'approve', expectedVersion: resubmitted.version },
  )
  await request(
    `/api/member/content/drafts/${draft.id}/publish`,
    editor,
    { expectedVersion: approved.version },
    403,
  )
  await request(
    `/api/member/content/drafts/${draft.id}/publish`,
    publisher,
    { expectedVersion: resubmitted.version },
    409,
  )
  await request(`/api/member/content/drafts/${draft.id}/publish`, publisher, {
    expectedVersion: approved.version,
  })
  const publicResult = await hub.request('/api/pages/faq')
  assert.equal(publicResult.response.headers.get('cache-control'), 'no-store')
  assert.equal(publicResult.data.document.title, payload.title)
  assert.deepEqual(
    publicResult.data.document.sourceCredits,
    payload.sourceCredits,
  )
  assert.equal(publicResult.data.revisionId, draft.id)
  for (const key of [
    'createdBy',
    'creatorEmail',
    'reviewedBy',
    'baseRevisionId',
    'basePublicationStatus',
  ])
    assert.equal(JSON.stringify(publicResult.data).includes(`"${key}"`), false)
  await request(
    `/api/member/content/drafts/${draft.id}/publish`,
    publisher,
    { expectedVersion: approved.version },
    409,
  )
})

test('page publication races and withdrawal invalidate stale review targets', async () => {
  const current = (await hub.request('/api/pages/faq')).data
  const payload = {
    ...PUBLIC_PAGE_DEFAULTS.faq,
    baseRevisionId: current.revisionId,
    basePublicationStatus: 'published',
  }
  const first = await candidate({
    ...payload,
    title: 'Synthetic first candidate',
  })
  const second = await candidate({
    ...payload,
    title: 'Synthetic competing candidate',
  })
  const outcomes = await Promise.all(
    [first, second].map((item) =>
      hub.request(`/api/member/content/drafts/${item.id}/publish`, {
        cookie: publisher,
        body: { expectedVersion: item.version },
      }),
    ),
  )
  assert.deepEqual(
    outcomes.map((result) => result.response.status).sort(),
    [200, 409],
  )
  const live = (await hub.request('/api/pages/faq')).data
  const stale = await candidate({
    ...PUBLIC_PAGE_DEFAULTS.faq,
    baseRevisionId: live.revisionId,
    basePublicationStatus: 'published',
  })
  await request(
    '/api/member/content/pages/faq/unpublish',
    publisher,
    { revisionId: current.revisionId, reason: 'Synthetic stale withdrawal.' },
    409,
  )
  await request('/api/member/content/pages/faq/unpublish', publisher, {
    revisionId: live.revisionId,
    reason: 'Synthetic withdrawal.',
  })
  assert.deepEqual((await hub.request('/api/pages/faq')).data, {
    state: 'unpublished',
    document: null,
    revisionId: null,
    publishedAt: null,
  })
  await request(
    `/api/member/content/drafts/${stale.id}/publish`,
    publisher,
    { expectedVersion: stale.version },
    409,
  )
  const audit = await hub.pool.query(
    "SELECT action FROM governance_audit WHERE actor_id=$1 AND target_type='page' AND target_id='faq' ORDER BY created_at",
    [hub.personas.operator.id],
  )
  assert.deepEqual(
    audit.rows.map((row) => row.action),
    ['content.published', 'content.published', 'content.unpublished'],
  )
})

test('page publication and withdrawal roll back when audit persistence fails', async (t) => {
  const publication = (
    await hub.pool.query(
      "SELECT revision_id FROM hub_content_publications WHERE content_type='page' AND content_key='faq'",
    )
  ).rows[0]
  const approved = await candidate({
    ...PUBLIC_PAGE_DEFAULTS.faq,
    baseRevisionId: publication.revision_id,
    basePublicationStatus: 'unpublished',
  })
  const trigger = `page_audit_${randomUUID().replaceAll('-', '')}`
  await hub.pool.query(
    `CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic page audit outage'; END $$`,
  )
  await hub.pool.query(
    `CREATE TRIGGER ${trigger} BEFORE INSERT ON governance_audit FOR EACH ROW WHEN (NEW.actor_id='${hub.personas.operator.id}'::uuid AND NEW.target_type='page') EXECUTE FUNCTION ${trigger}()`,
  )
  t.after(async () => {
    await hub.pool.query(
      `DROP TRIGGER IF EXISTS ${trigger} ON governance_audit`,
    )
    await hub.pool.query(`DROP FUNCTION IF EXISTS ${trigger}()`)
  })
  await request(
    `/api/member/content/drafts/${approved.id}/publish`,
    publisher,
    { expectedVersion: approved.version },
    500,
  )
  assert.equal((await hub.request('/api/pages/faq')).data.state, 'unpublished')
  assert.equal(
    (
      await hub.pool.query(
        'SELECT status FROM hub_content_revisions WHERE id=$1',
        [approved.id],
      )
    ).rows[0].status,
    'approved',
  )
  await hub.pool.query(`DROP TRIGGER ${trigger} ON governance_audit`)
  await request(
    `/api/member/content/drafts/${approved.id}/publish`,
    publisher,
    { expectedVersion: approved.version },
  )
  await hub.pool.query(
    `CREATE TRIGGER ${trigger} BEFORE INSERT ON governance_audit FOR EACH ROW WHEN (NEW.actor_id='${hub.personas.operator.id}'::uuid AND NEW.target_type='page') EXECUTE FUNCTION ${trigger}()`,
  )
  await request(
    '/api/member/content/pages/faq/unpublish',
    publisher,
    { revisionId: approved.id, reason: 'Synthetic withdrawal outage.' },
    500,
  )
  assert.equal((await hub.request('/api/pages/faq')).data.state, 'published')
})
