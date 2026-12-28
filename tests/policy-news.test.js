import test from 'node:test'
import assert from 'node:assert/strict'
import {
  newsResource,
  importPolicyNews,
} from '../scripts/agent/policy-news-import.mjs'
import { selectPolicyNews } from '../shared/policyNews.js'
import { validateEditableContent } from '../shared/contentValidation.js'

const sample = () => ({
  title: 'Example policy update',
  url: 'https://example.org/update?utm_source=test',
  summary: 'A source-grounded summary of this policy update.',
  publisher: 'Example institution',
  policyNews: {
    stream: 'eu',
    sourcePublishedAt: '2026-11-28T09:00:00Z',
    checkedAt: '2026-11-29T09:00:00Z',
    status: 'Proposal',
    significance: 'Relevant to youth consultation.',
    caveat: 'Verify the original text before advocacy use.',
    provenance: 'test scan',
    citations: ['https://example.org/update'],
  },
})
test('news preserves metadata through content validation and canonicalises duplicate URLs', () => {
  const a = newsResource(sample())
  const b = newsResource({ ...sample(), url: 'https://example.org/update' })
  assert.equal(a.slug, b.slug)
  assert.deepEqual(
    validateEditableContent('resource', a).value.policyNews,
    a.policyNews,
  )
  assert.equal(a.policyNews.deadlineAt, null)
})
test('news rejects missing evidence, invalid dates and unsupported streams', () => {
  for (const patch of [
    { citations: [] },
    { caveat: '' },
    { stream: 'other' },
    { checkedAt: 'yesterday' },
  ])
    assert.throws(() =>
      newsResource({
        ...sample(),
        policyNews: { ...sample().policyNews, ...patch },
      }),
    )
  assert.throws(() => newsResource({ ...sample(), url: 'javascript:alert(1)' }))
})
test('tracker filters published catalogue inputs by stream and search', () => {
  const item = newsResource(sample())
  assert.equal(
    selectPolicyNews([item, { title: 'ordinary resource' }]).length,
    1,
  )
  assert.equal(selectPolicyNews([item], { stream: 'g20' }).length, 0)
  assert.equal(selectPolicyNews([item], { search: 'consultation' }).length, 1)
})
test('import creates and submits once; never reviews or publishes', async () => {
  const calls = []
  const client = {
    memberGet: async () => ({ items: [], publications: [] }),
    memberPost: async (path) => {
      calls.push(path)
      return { item: { id: 'test-id' } }
    },
  }
  const result = await importPolicyNews([sample(), sample()], client)
  assert.deepEqual(calls, [
    '/api/member/content/drafts',
    '/api/member/content/drafts/test-id/submit',
  ])
  assert.equal(result[1].status, 'already_recorded')
})
test('existing candidates including human edits are never overwritten', async () => {
  const item = newsResource(sample())
  const client = {
    memberGet: async () => ({
      items: [{ contentType: 'resource', contentKey: item.slug }],
    }),
    memberPost: async () => assert.fail('must not write'),
  }
  assert.equal(
    (await importPolicyNews([sample()], client))[0].status,
    'already_recorded',
  )
})
