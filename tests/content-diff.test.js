import assert from 'node:assert/strict'
import test from 'node:test'
import {
  diffWords,
  fieldChanges,
  livePayloadFor,
  readable,
} from '../src/features/content-workspace/contentDiff.js'

test('word diff marks only the changed words', () => {
  const parts = diffWords(
    'Consultations on 5 Dec.',
    'Consultations held on 5 Dec.',
  )
  assert.deepEqual(
    parts
      .filter((part) => part.op !== 'same')
      .map((part) => [part.op, part.text]),
    [['add', 'held ']],
  )
  assert.equal(
    parts
      .filter((part) => part.op !== 'del')
      .map((part) => part.text)
      .join(''),
    'Consultations held on 5 Dec.',
  )
})

test('field changes list changed fields only, in a stable order', () => {
  const live = {
    slug: 'a',
    title: 'Old',
    body: 'Same text',
    pinned: true,
    publishedAt: 'x',
  }
  const draft = {
    slug: 'a',
    title: 'New',
    body: 'Same text',
    pinned: true,
    ctaUrl: 'https://a.org',
  }
  const changes = fieldChanges(live, draft)
  assert.deepEqual(
    changes.map((change) => change.key),
    ['title', 'ctaUrl'],
  )
  assert.equal(changes[0].before, 'Old')
  assert.equal(changes[1].before, '')
})

test('nested values read as text and named links as label → url', () => {
  assert.equal(
    readable({ label: 'Doc', url: 'https://a.org' }),
    'Doc → https://a.org',
  )
  assert.equal(readable(true), 'Yes')
  const changes = fieldChanges(
    {
      streams: [{ title: 'Gov', docs: [{ label: 'FP', url: 'https://old' }] }],
    },
    {
      streams: [{ title: 'Gov', docs: [{ label: 'FP', url: 'https://new' }] }],
    },
  )
  assert.equal(changes.length, 1)
  assert.match(changes[0].after, /FP → https:\/\/new/)
})

test('live payload comes from the publication, else the live list', () => {
  const data = {
    publications: [
      {
        contentType: 'announcement',
        contentKey: 'a',
        payload: { title: 'Pub' },
        revisionId: 'r1',
      },
    ],
    live: { announcements: [{ slug: 'b', title: 'Seed' }], events: [] },
  }
  assert.equal(
    livePayloadFor(
      { id: 'x', contentType: 'announcement', contentKey: 'a' },
      data,
    ).title,
    'Pub',
  )
  assert.equal(
    livePayloadFor(
      { id: 'r1', contentType: 'announcement', contentKey: 'a' },
      data,
    ),
    null,
  )
  assert.equal(
    livePayloadFor(
      { id: 'x', contentType: 'announcement', contentKey: 'b' },
      data,
    ).title,
    'Seed',
  )
  assert.equal(
    livePayloadFor(
      { id: 'x', contentType: 'announcement', contentKey: 'c' },
      data,
    ),
    null,
  )
})
