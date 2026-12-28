import test from 'node:test'
import assert from 'node:assert/strict'
import { assembleFeed } from '../server/lib/feed.js'
import { buildAgenda, filterAgenda } from '../src/lib/homeAgenda.js'
import {
  calendarMonth,
  groupEventsByDate,
  eventsInCalendarWeek,
  eventsOnCalendarDay,
  eventsInCalendarMonth,
} from '../src/lib/monthCalendar.js'
import { buildCalendar } from '../server/lib/ics.js'
import { calendarEntries } from '../server/lib/calendarEntries.js'
import { remindableEvent } from '../server/lib/notifications/eventReminders.js'

const now = new Date('2026-12-19T12:00:00Z')
const base = {
  announcements: [],
  coys: [],
  council: [],
  submissions: [],
  events: [],
}
test('My groups reaches the sixth call and fourth deadline, excludes day ten', () => {
  const events = Array.from({ length: 6 }, (_, i) => ({
    slug: 'call' + i,
    startsAt: '2026-12-20T0' + i + ':30:00Z',
    wg: { slug: i === 5 ? 'mine' : 'other' },
  }))
  const submissions = events.slice(0, 5).map((e, i) => ({
    ...e,
    deadlineAt: i === 4 ? '2026-12-29T12:00:00Z' : e.startsAt,
    status: 'open',
    wg: { slug: i >= 3 ? 'mine' : 'other' },
  }))
  const days = buildAgenda({
    ...assembleFeed({ ...base, events, submissions }, now),
    now,
    tz: 'UTC',
  })
  assert.deepEqual(
    filterAgenda(days, 'groups', ['mine']).flatMap((d) =>
      d.items.map((i) => i.id),
    ),
    ['submission-call3', 'event-call5'],
  )
})
test('local month, today, grid and Monday week agree across a UTC rollover and DST', () => {
  const tz = 'America/New_York'
  const e = { startsAt: '2026-03-01T00:30:00Z' }
  const month = calendarMonth(new Date(e.startsAt), tz)
  assert.deepEqual(month, { year: 2026, month: 1 })
  assert.deepEqual(groupEventsByDate([e], tz).get('2026-02-28'), [e])
  assert.deepEqual(eventsOnCalendarDay([e], '2026-02-28', tz), [e])
  assert.deepEqual(eventsInCalendarMonth([e], month, tz), [e])
  const sunday = { startsAt: '2026-03-09T03:59:00Z' }
  const monday = { startsAt: '2026-03-09T04:00:00Z' }
  assert.deepEqual(
    eventsInCalendarWeek(
      [sunday, monday],
      new Date('2026-03-02T05:00:00Z'),
      tz,
    ),
    [sunday],
  )
})
test('portal close replaces the calendar block everywhere and never becomes a live call', () => {
  const slug = 'finance-work-programme-portal-close-2027'
  const event = {
    slug,
    title: 'Finance',
    startsAt: '2027-02-28T08:00:00Z',
    endsAt: '2027-02-28T09:00:00Z',
    remindAllMembers: true,
  }
  const entries = calendarEntries([event]).filter((e) => e.slug === slug)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].startsAt, '2027-02-27T23:00:00.000Z')
  const ics = buildCalendar({ name: 'demo', events: entries })
  assert.match(ics, /DTSTART:20270227T230000Z/)
  assert.doesNotMatch(ics, /DTEND:/)
  assert.equal(remindableEvent(event), null)
  const date = new Date('2027-02-26T00:00:00Z')
  const feed = assembleFeed({ ...base, events: [event] }, date)
  const days = buildAgenda({ ...feed, now: date, tz: 'UTC' })
  assert.equal(
    days
      .flatMap((d) => d.items)
      .filter(
        (i) =>
          i.id === 'filing-' + slug &&
          i.at === entries[0].startsAt &&
          i.groupSlug === 'finance' &&
          i.kind === 'deadline',
      ).length,
    1,
  )
  assert.equal(feed.week.length, 0)
  assert.equal(
    assembleFeed({ ...base, events: [event] }, new Date('2027-02-28T08:30:00Z'))
      .live,
    null,
  )
})
