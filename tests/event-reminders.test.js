import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatEventWhen,
  remindableEvent,
  plannedEventReminderJobs,
  eventReminderCopy,
  EVENT_REMINDER_OFFSETS_MS,
} from '../server/lib/notifications/eventReminders.js'

const consultation1 = {
  contentType: 'event',
  contentKey: 'epg-fp-mandate-reforms-consultation-1',
  status: 'published',
  payload: {
    slug: 'epg-fp-mandate-reforms-consultation-1',
    title: 'EPG + FP Mandate Reforms Consultation 1',
    type: 'constituency_call',
    startsAt: '2026-12-05T16:00:00.000Z',
    endsAt: '2026-12-05T17:30:00.000Z',
    meetingUrl: 'https://sh-se.zoom.us/meeting/register/Example000000000000009',
  },
}

test('constituency calls get 24-hour, 1-hour and start reminders', () => {
  const event = remindableEvent(consultation1)
  assert.equal(event.slug, consultation1.contentKey)
  const jobs = plannedEventReminderJobs(event, '2026-12-02T19:33:00.000Z')
  assert.deepEqual(
    jobs.map((job) => [job.kind, job.fireAt, job.audience, job.dedupeBase]),
    [
      [
        'tomorrow',
        '2026-12-04T16:00:00.000Z',
        'all_members',
        'event_reminder:epg-fp-mandate-reforms-consultation-1:tomorrow',
      ],
      [
        'one_hour',
        '2026-12-05T15:00:00.000Z',
        'all_members',
        'event_reminder:epg-fp-mandate-reforms-consultation-1:one_hour',
      ],
      [
        'starting',
        '2026-12-05T16:00:00.000Z',
        'all_members',
        'event_reminder:epg-fp-mandate-reforms-consultation-1:starting',
      ],
    ],
  )
  assert.equal(
    Date.parse(jobs[0].fireAt),
    Date.parse(event.startsAt) - EVENT_REMINDER_OFFSETS_MS.tomorrow,
  )
})

test('working-group calls and missed reminder windows are not planned', () => {
  assert.equal(
    remindableEvent({
      ...consultation1,
      payload: { ...consultation1.payload, type: 'wg_call' },
    }),
    null,
  )
  const optedIn = remindableEvent({
    ...consultation1,
    contentKey: 'energy-wg-cop31-debrief',
    payload: {
      ...consultation1.payload,
      slug: 'energy-wg-cop31-debrief',
      title: 'Back to the Future with COP31: Energy Negotiations Debrief',
      type: 'wg_call',
      startsAt: '2026-12-06T16:00:00.000Z',
      endsAt: '2026-12-06T17:30:00.000Z',
      remindAllMembers: true,
      meetingUrl: 'https://form.jotform.com/000000000000001',
    },
  })
  assert.equal(optedIn.slug, 'energy-wg-cop31-debrief')
  assert.equal(optedIn.meetingUrl, 'https://form.jotform.com/000000000000001')
  const jobs = plannedEventReminderJobs(optedIn, '2026-12-03T08:00:00.000Z')
  assert.deepEqual(
    jobs.map((job) => [job.kind, job.fireAt]),
    [
      ['tomorrow', '2026-12-05T16:00:00.000Z'],
      ['one_hour', '2026-12-06T15:00:00.000Z'],
      ['starting', '2026-12-06T16:00:00.000Z'],
    ],
  )
  const tomorrow = eventReminderCopy(jobs[0], { timezone: 'Asia/Bangkok' })
  assert.match(tomorrow.title, /16:00 UTC \(register\)/)
  assert.doesNotMatch(tomorrow.title, /Zoom/)
  assert.match(tomorrow.body, /form\.jotform\.com\/000000000000001/)
  const event = remindableEvent(consultation1)
  const afterStart = plannedEventReminderJobs(event, '2026-12-05T17:01:00.000Z')
  assert.deepEqual(afterStart, [])
  const justAfter24h = plannedEventReminderJobs(
    event,
    '2026-12-04T17:30:00.000Z',
  )
  assert.deepEqual(
    justAfter24h.map((job) => job.kind),
    ['one_hour', 'starting'],
  )
})

test('reminder copy includes UTC, local time, and the Zoom registration link', () => {
  const jobs = plannedEventReminderJobs(
    remindableEvent(consultation1),
    '2026-12-02T19:33:00.000Z',
  )
  const tomorrow = eventReminderCopy(jobs[0], { timezone: 'Asia/Bangkok' })
  assert.match(
    tomorrow.title,
    /Tomorrow: EPG \+ FP Mandate Reforms Consultation 1, 16:00 UTC \(register on Zoom\)/,
  )
  assert.match(tomorrow.body, /16:00 UTC/)
  assert.match(tomorrow.body, /23:00/)
  assert.match(
    tomorrow.body,
    /sh-se\.zoom\.us\/meeting\/register\/Example000000000000009/,
  )
  assert.equal(tomorrow.actionLabel, 'Open the event')

  const hour = eventReminderCopy(jobs[1], { timezone: 'UTC' })
  assert.match(hour.title, /^In 1 hour:/)
  assert.equal(hour.priority, 'urgent')
  assert.doesNotMatch(hour.body, /23:00/)

  const start = eventReminderCopy(jobs[2], { timezone: 'Asia/Bangkok' })
  assert.match(start.title, /^Happening now:/)
  assert.equal(start.actionLabel, 'Join the call')
  assert.match(start.body, /happening now/i)
  assert.match(start.body, /16:00 UTC · 23:00/)
})

test('formatEventWhen keeps a UTC-only label when the zone is UTC', () => {
  assert.equal(
    formatEventWhen('2026-12-05T16:00:00.000Z', 'UTC'),
    'Sat 5 Dec · 16:00 UTC',
  )
})
