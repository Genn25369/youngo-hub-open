import test from 'node:test'
import assert from 'node:assert/strict'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  selectThisWeek,
  validateActionInput,
  DEFAULT_PILOT_WG,
} from '../shared/publicActions.js'
import { WORKING_GROUPS } from '../shared/workingGroups.js'

globalThis.React = React
const { ThisWeekList } = await import('../src/components/ThisWeek.jsx')
const { wallTimeToOffsetIso } =
  await import('../src/features/public-actions/PublicActionsPilot.jsx')

const now = Date.parse('2026-12-16T00:00:00Z')
const row = {
  id: 'internal-id',
  title: 'Public fixture',
  workingGroup: { slug: 'gender', name: 'Women & Gender' },
  ownerTeam: 'Policy team',
  deadlineAt: '2026-12-18T10:00:00+01:00',
  deadlineZone: 'Europe/Berlin',
  reviewedAt: '2026-12-15T12:00:00Z',
  reviewedBy: 'reviewer-id',
  createdBy: 'creator-id',
  reviewNote: 'Never emit',
  visibility: 'public',
  status: 'open',
  sourceUrl: 'https://example.org/source',
  nextActionUrl: 'https://example.org/action',
  nextActionLabel: 'Send inputs',
}

test('This week is fetched through the cookie-free public read path', async () => {
  const { createPublicReadDeduper } = await import('../src/lib/publicRead.js')
  const read = createPublicReadDeduper(async (path) => ({ path }))
  assert.deepEqual(await read('/this-week'), { path: '/this-week' })
})

test('the pilot working group exists', () => {
  assert.ok(WORKING_GROUPS.some((group) => group.slug === DEFAULT_PILOT_WG))
})

test('This week emits only whitelisted public fields', () => {
  const [item] = selectThisWeek([row], now)
  assert.deepEqual(Object.keys(item).sort(), [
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
  assert.equal(item.deadlineAt, '2026-12-18T09:00:00.000Z')
  assert.equal(item.sourceHost, 'example.org')
  assert.doesNotMatch(
    JSON.stringify(item),
    /internal-id|reviewer-id|creator-id|Never emit/,
  )
})

test('This week excludes private, draft, expired, unreviewed, distant or ambiguous rows', () => {
  const patches = [
    { visibility: 'member' },
    { visibility: undefined },
    { status: 'draft' },
    { status: 'pending_review' },
    { status: 'closed' },
    { deadlineAt: '2026-12-15T00:00:00Z' },
    { reviewedAt: null },
    { reviewedAt: '2026-12-17T00:00:00Z' },
    { deadlineAt: '2026-12-24T00:00:01Z' },
    { deadlineAt: '2026-12-18T10:00:00' },
    { deadlineZone: 'Mars/Olympus' },
    { sourceUrl: 'javascript:void(0)' },
    { sourceUrl: 'http://example.org/insecure' },
    { nextActionUrl: 'https://user:password@example.org/' },
    { ownerTeam: '' },
    { ownerTeam: 'jane.doe@example.org' },
    { ownerTeam: '+41 79 123 45 67' },
  ]
  assert.deepEqual(
    selectThisWeek(
      patches.map((p) => ({ ...row, ...p })),
      now,
    ),
    [],
  )
})

test('This week shows at most three, soonest deadline first', () => {
  const rows = [20, 17, 19, 18].map((d) => ({
    ...row,
    deadlineAt: `2026-12-${d}T12:00:00Z`,
  }))
  assert.deepEqual(
    selectThisWeek(rows, now).map((r) => r.deadlineAt.slice(8, 10)),
    ['17', '18', '19'],
  )
  assert.throws(() => selectThisWeek([row], NaN), /clock/)
})

test('submission validation needs an official https source, an offset deadline and a team label', () => {
  const ok = validateActionInput({
    title: 'Gender call inputs',
    sourceUrl: 'https://unfccc.int/call',
    deadlineAt: '2027-01-15T23:59:00+01:00',
    deadlineZone: 'Europe/Berlin',
    ownerTeam: 'Women & Gender policy team',
    nextActionUrl: 'https://example.org/form',
    visibility: 'public',
  })
  assert.equal(ok.value.deadlineAt, '2027-01-15T22:59:00.000Z')
  const bad = validateActionInput({
    title: 'x',
    sourceUrl: 'http://unfccc.int',
    deadlineAt: '2027-01-15 23:59',
    deadlineZone: 'Nowhere',
    ownerTeam: 'me@example.org',
    nextActionUrl: 'ftp://x',
    visibility: 'everyone',
  })
  assert.deepEqual(Object.keys(bad.fields).sort(), [
    'deadlineAt',
    'deadlineZone',
    'nextActionUrl',
    'ownerTeam',
    'sourceUrl',
    'title',
    'visibility',
  ])
  assert.equal(
    validateActionInput({ ...ok.value, visibility: undefined }).value
      .visibility,
    'member',
  )
})

test('pilot form converts a wall-clock deadline to an explicit offset', () => {
  assert.equal(
    wallTimeToOffsetIso('2027-01-15T23:59', 'Europe/Berlin'),
    '2027-01-15T23:59:00+01:00',
  )
  assert.equal(
    wallTimeToOffsetIso('2027-07-15T23:59', 'Europe/Berlin'),
    '2027-07-15T23:59:00+02:00',
  )
  assert.equal(
    wallTimeToOffsetIso('2027-01-15T09:00', 'UTC'),
    '2027-01-15T09:00:00+00:00',
  )
  assert.equal(wallTimeToOffsetIso('', 'UTC'), '')
})

test('This week renders deadline with zone, source, owner team and next action', () => {
  const [item] = selectThisWeek([row], now)
  const html = renderToStaticMarkup(
    createElement(ThisWeekList, {
      items: [item],
      now,
      directoryHref: '/about/working-groups',
    }),
  )
  assert.match(html, /Europe\/Berlin/)
  assert.match(html, /09:00 UTC/)
  assert.match(html, /example\.org/)
  assert.match(html, /Policy team · Women &amp; Gender/)
  assert.match(html, /Next action: Send inputs/)
  assert.match(html, /closes in 2 days/)
})

test('This week empty state links to the directory and never shows a stale deadline', () => {
  const [item] = selectThisWeek([row], now)
  const later = Date.parse('2026-12-19T00:00:00Z')
  const html = renderToStaticMarkup(
    createElement(ThisWeekList, {
      items: [item],
      now: later,
      directoryHref: '/about/working-groups',
      pilotName: 'Women & Gender',
    }),
  )
  assert.doesNotMatch(html, /Public fixture/)
  assert.match(html, /No reviewed public actions close in the next 7 days/)
  assert.match(html, /href="\/about\/working-groups"/)
  assert.match(html, /pilot: Women &amp; Gender working group/)
})
