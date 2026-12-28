import test from 'node:test'
import assert from 'node:assert/strict'
import { recentUpdates, unreadUpdates } from '../shared/homeUpdates.js'
import { assembleFeed } from '../server/lib/feed.js'

const now = new Date('2026-12-01T12:00:00Z')
const groups = [{ slug: 'cwp', name: 'Chemicals, Waste & Pollution (CWP)' }]
const announcements = [
  {
    slug: 'pinned',
    title: 'Pinned',
    pinned: true,
    publishedAt: '2026-12-01T09:00:00Z',
  },
  {
    slug: 'cwp-launch',
    title: 'CWP launch',
    wg: 'cwp',
    pinned: false,
    publishedAt: '2026-12-01T09:08:51Z',
    ctaUrl: 'https://forms.gle/Example0000000012',
    ctaLabel: 'CWP Membership Form',
  },
  {
    slug: 'old',
    title: 'Old',
    pinned: false,
    publishedAt: '2026-10-01T09:00:00Z',
  },
  {
    slug: 'future',
    title: 'Future',
    pinned: false,
    publishedAt: '2026-12-05T09:00:00Z',
  },
  {
    slug: 'plain',
    title: 'Plain',
    pinned: false,
    publishedAt: '2026-11-30T09:00:00Z',
  },
]

test('recent unpinned announcements become Home updates, newest first', () => {
  const updates = recentUpdates(announcements, groups, now)
  assert.deepEqual(
    updates.map((u) => u.slug),
    ['cwp-launch', 'plain'],
  )
  assert.equal(updates[0].href, '/groups/cwp#news-cwp-launch')
  assert.equal(updates[0].wgName, 'Chemicals, Waste & Pollution (CWP)')
  assert.equal(updates[1].href, null)
})

test('read updates are hidden', () => {
  const updates = recentUpdates(announcements, groups, now)
  assert.deepEqual(
    unreadUpdates(updates, ['cwp-launch']).map((u) => u.slug),
    ['plain'],
  )
})

test('the feed carries updates without touching pins', () => {
  const feed = assembleFeed(
    {
      events: [],
      submissions: [],
      council: [],
      coys: [],
      announcements,
      groups,
    },
    now,
  )
  assert.deepEqual(
    feed.pinned.map((p) => p.slug),
    ['pinned'],
  )
  assert.deepEqual(
    feed.updates.map((u) => u.slug),
    ['cwp-launch', 'plain'],
  )
})
