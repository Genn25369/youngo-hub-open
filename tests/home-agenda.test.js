import test from 'node:test'
import assert from 'node:assert/strict'
import {
  attentionCards,
  buildAgenda,
  closingSoonFilings,
  filterAgenda,
  filingCountdown,
  isEngagement,
  sb66Runway,
  timeLeft,
  waffleCells,
} from '../src/lib/homeAgenda.js'
import { GYS_COP31_OUTCOMES } from '../src/content/gysCop31Outcomes.js'

const now = new Date('2026-12-01T04:00:00Z')
const closing = [
  {
    kind: 'submission',
    slug: 'today',
    title: 'Closes today',
    deadlineAt: '2026-12-01T09:00:00Z',
    wg: { slug: 'adaptation', name: 'Adaptation' },
  },
  {
    kind: 'decision',
    slug: 'policy',
    title: 'Council decision',
    deadlineAt: '2026-12-03T21:00:00Z',
  },
]
const week = [
  {
    slug: 'webinar',
    type: 'webinar',
    title: 'Webinar',
    startsAt: '2026-12-02T12:00:00Z',
    endsAt: '2026-12-02T13:00:00Z',
    wg: { slug: 'nature', name: 'Nature' },
  },
]

test('the agenda groups deadlines and meetings by local day, in order', () => {
  const days = buildAgenda({ week, closing, now, tz: 'UTC' })
  assert.deepEqual(
    days.map((d) => [d.key, d.items.map((i) => i.kind)]),
    [
      ['2026-12-01', ['deadline']],
      ['2026-12-02', ['meeting']],
      ['2026-12-03', ['decision']],
    ],
  )
  assert.equal(days[0].isToday, true)
  assert.equal(days[0].weekday, 'Today')
  assert.equal(days[1].relative, 'Tomorrow')
  assert.equal(days[2].items[0].href, '/council/policy')
})

test('agenda filters keep only the matching kinds or groups', () => {
  const days = buildAgenda({ week, closing, now, tz: 'UTC' })
  const count = (f, slugs) =>
    filterAgenda(days, f, slugs).reduce((n, d) => n + d.items.length, 0)
  assert.equal(count('all'), 3)
  assert.equal(count('deadlines'), 2)
  assert.equal(count('meetings'), 1)
  assert.equal(count('groups', ['nature']), 1)
})

test('time left reads in hours under a day and days beyond', () => {
  assert.equal(timeLeft('2026-12-01T09:30:00Z', now), '5 h 30 m')
  assert.equal(timeLeft('2026-12-03T06:00:00Z', now), '2 d 2 h')
  assert.equal(timeLeft('2026-11-30T00:00:00Z', now), 'closed')
})

test('attention cards put the soonest deadline first, then pinned reforms', () => {
  const reforms = {
    slug: 'reforms',
    title: 'Join the Reforms Team',
    layout: 'engagement',
    callout: {
      body: 'First priority: the FP mandate and the Election mandate.',
    },
    streams: [
      {
        id: 'gov',
        title: 'Governance',
        docs: [{ label: 'FP mandate', url: 'https://x.test/a' }],
      },
      {
        id: 'fin',
        title: 'Finance',
        docs: [{ label: 'Funding guidelines', url: 'https://x.test/b' }],
      },
    ],
  }
  const plain = { slug: 'plain', title: 'Plain pin' }
  const cards = attentionCards({
    closing,
    pinned: [plain, reforms],
    hasWorkspace: true,
    now,
  })
  assert.deepEqual(
    cards.map((c) => [c.type, c.size]),
    [
      ['deadline', 'lg'],
      ['engagement', 'md'],
    ],
  )
  assert.deepEqual(
    cards[1].streams.map((s) => [s.id, s.priority]),
    [
      ['gov', true],
      ['fin', false],
    ],
  )
  assert.equal(isEngagement(plain), false)

  const newcomer = attentionCards({
    closing: [],
    pinned: [],
    hasWorkspace: false,
    now,
  })
  assert.deepEqual(
    newcomer.map((c) => c.type),
    ['joinGroup'],
  )
  assert.deepEqual(
    attentionCards({ closing: [], pinned: [], hasWorkspace: true, now }),
    [],
  )
})

test('the SB66 runway counts days and only open calls closing before it', () => {
  const runway = sb66Runway({
    opensAt: '2027-06-07T08:00:00Z',
    now,
    submissions: [
      { slug: 'soon', deadlineAt: '2026-12-10T00:00:00Z' },
      { slug: 'past', deadlineAt: '2026-11-01T00:00:00Z' },
      { slug: 'after', deadlineAt: '2027-07-01T00:00:00Z' },
    ],
  })
  assert.equal(runway.days, 189)
  assert.equal(runway.pct, 5)
  assert.deepEqual(
    runway.before.map((s) => s.slug),
    ['soon'],
  )
  assert.equal(runway.ticks[0].label, 'Dec')
  assert.ok(runway.ticks.every((t) => t.pct > 0 && t.pct < 100))
})

test('the GYS waffle has one cell per ask and matches the headline', () => {
  const cells = waffleCells(GYS_COP31_OUTCOMES.categories)
  assert.equal(cells.length, GYS_COP31_OUTCOMES.total)
  const inText = cells.filter((c) =>
    ['stated', 'partial'].includes(c.category),
  ).length
  assert.equal(inText, GYS_COP31_OUTCOMES.landed)
})

test('closingSoonFilings: at most 4, dated upcoming first, undated fill the gap', () => {
  const n = new Date('2026-12-12T12:00:00Z')
  const f = (slug, deadlineAt) => ({ slug, deadlineAt })
  const rows = [
    f('past', '2026-12-01T10:00:00Z'),
    f('undated', null),
    f('b', '2027-02-28T10:00:00Z'),
    f('a', '2027-01-22T10:00:00Z'),
    f('c', '2027-03-31T10:00:00Z'),
    f('d', '2027-05-02T10:00:00Z'),
    f('e', '2027-06-30T10:00:00Z'),
  ]
  assert.deepEqual(
    closingSoonFilings(rows, n).map((x) => x.slug),
    ['a', 'b', 'c', 'd'],
  )
  assert.deepEqual(
    closingSoonFilings(rows.slice(0, 4), n).map((x) => x.slug),
    ['a', 'b', 'undated', 'past'],
  )
  assert.deepEqual(closingSoonFilings(undefined, n), [])
})

test('filingCountdown: Berlin-day pills with a Next up lead', () => {
  const n = new Date('2026-12-12T12:00:00Z')
  assert.deepEqual(filingCountdown('2026-12-12T20:00:00Z', n), {
    label: 'Today',
    tone: 'danger',
  })
  assert.equal(filingCountdown('2026-12-13T10:00:00Z', n).label, 'Tomorrow')
  assert.deepEqual(filingCountdown('2027-01-22T10:00:00Z', n), {
    label: 'In 41d',
    tone: 'neutral',
  })
  assert.deepEqual(filingCountdown('2027-01-22T10:00:00Z', n, { next: true }), {
    label: 'Next up · in 41d',
    tone: 'neutral',
  })
  assert.equal(filingCountdown('2026-12-17T10:00:00Z', n).tone, 'warn')
  // 23:30 UTC on the 12th is already the 13th in Berlin
  assert.equal(filingCountdown('2026-12-12T23:30:00Z', n).label, 'Tomorrow')
  assert.equal(filingCountdown(null, n).label, 'No date yet')
})
