import assert from 'node:assert/strict'
import test from 'node:test'
import { QA_GROUP } from '../shared/cpSessions.js'
import {
  buildGroupActivityMap,
  compareGroupsByActivity,
  emptyGroupActivity,
  formatGroupActivity,
  formatUpcomingSubmission,
  submissionAlertAt,
} from '../shared/groupActivity.js'

const NOW = new Date('2026-12-18T12:00:00.000Z')

test('submissionAlertAt maps 2d, 7d, and 14d windows and ignores past/distant dates', () => {
  assert.equal(submissionAlertAt('2026-12-18T11:59:00.000Z', NOW), null)
  assert.equal(submissionAlertAt('2027-01-15T12:00:00.000Z', NOW), null)
  assert.equal(submissionAlertAt('not-a-date', NOW), null)

  // Within 2 days: deadline - 2d (clamped to <= now)
  assert.equal(
    submissionAlertAt('2026-12-20T00:00:00.000Z', NOW),
    '2026-12-18T00:00:00.000Z',
  )
  // Within 7 days: deadline - 7d
  assert.equal(
    submissionAlertAt('2026-12-23T12:00:00.000Z', NOW),
    '2026-12-16T12:00:00.000Z',
  )
  // Within 14 days: deadline - 14d
  assert.equal(
    submissionAlertAt('2026-12-30T12:00:00.000Z', NOW),
    '2026-12-16T12:00:00.000Z',
  )
})

test('buildGroupActivityMap ranks announcements, submission notifications, calls, and ignores QA group', () => {
  const map = buildGroupActivityMap({
    announcements: [
      {
        slug: 'cwp-debrief',
        wg: 'cwp',
        publishedAt: '2026-12-17T18:00:00.000Z',
      },
      {
        slug: 'energy-old',
        wg: 'energy',
        publishedAt: '2026-12-01T10:00:00.000Z',
      },
      {
        slug: 'qa-ann',
        wg: QA_GROUP.slug,
        publishedAt: '2026-12-18T11:59:00.000Z',
      },
    ],
    notificationEvents: [
      {
        wg: 'gender',
        at: '2026-12-18T10:00:00.000Z',
        kind: 'submission_notification',
      },
    ],
    events: [
      {
        slug: 'energy-call',
        type: 'wg_call',
        wg: { slug: 'energy' },
        startsAt: '2026-12-06T14:00:00.000Z',
      },
      {
        // Future unfccc_session must NOT be treated as past session activity
        slug: 'adaptation-portal',
        type: 'unfccc_session',
        wg: { slug: 'adaptation' },
        startsAt: '2027-09-30T07:00:00.000Z',
      },
      {
        // Past session with no announcement
        slug: 'jt-debrief',
        type: 'wg_call',
        wg: { slug: 'just-transition' },
        startsAt: '2026-10-08T13:00:00.000Z',
      },
    ],
    filings: [
      {
        slug: 'finance-future',
        wg: { slug: 'finance' },
        deadlineAt: '2027-01-22T22:59:00.000Z',
      },
      {
        slug: 'science-future',
        wg: { slug: 'science' },
        deadlineAt: '2027-02-28T23:00:00.000Z',
      },
      {
        slug: 'oceans-soon',
        wg: { slug: 'oceans' },
        deadlineAt: '2026-12-20T06:00:00.000Z',
      },
    ],
    submissions: [
      {
        slug: 'oceans-soon-dup',
        wg: { slug: 'oceans' },
        status: 'open',
        deadlineAt: '2026-12-20T06:00:00.000Z',
      },
    ],
    now: NOW,
  })

  assert.equal(map.has(QA_GROUP.slug), false)
  assert.equal(map.has('adaptation'), false)

  assert.equal(map.get('gender').latestActivityKind, 'submission_notification')
  assert.equal(map.get('gender').latestActivityAt, '2026-12-18T10:00:00.000Z')

  assert.equal(map.get('cwp').latestActivityKind, 'announcement')
  assert.equal(map.get('oceans').latestActivityKind, 'submission_notification')
  assert.equal(map.get('oceans').latestActivityAt, '2026-12-18T06:00:00.000Z')
  assert.equal(map.get('oceans').upcomingSubmissionCount, 2)

  assert.equal(map.get('energy').latestActivityAt, '2026-12-06T14:00:00.000Z')
  assert.equal(map.get('energy').latestActivityKind, 'event')

  assert.equal(map.get('finance').latestActivityAt, null)
  assert.equal(map.get('finance').nextSubmissionAt, '2027-01-22T22:59:00.000Z')

  const groups = [
    { slug: 'water', name: 'Water', activity: emptyGroupActivity() },
    { slug: 'ace', name: 'ACE', activity: emptyGroupActivity() },
    { slug: 'science', name: 'Science', activity: map.get('science') },
    {
      slug: 'finance',
      name: 'Finance & Markets',
      activity: map.get('finance'),
    },
    {
      slug: 'just-transition',
      name: 'Just Transition',
      activity: map.get('just-transition'),
    },
    { slug: 'energy', name: 'Energy', activity: map.get('energy') },
    { slug: 'cwp', name: 'CWP', activity: map.get('cwp') },
    { slug: 'oceans', name: 'Oceans', activity: map.get('oceans') },
    { slug: 'gender', name: 'Women & Gender', activity: map.get('gender') },
  ]

  const ordered = groups.sort(compareGroupsByActivity).map((g) => g.slug)
  assert.deepEqual(ordered, [
    'gender', // submission notification 2026-12-18 10:00
    'oceans', // imminent submission alert 2026-12-18 06:00
    'cwp', // announcement 2026-12-17 18:00
    'energy', // call 2026-12-06
    'just-transition', // call 2026-10-08
    'finance', // upcoming filing Jan 2027
    'science', // upcoming filing Feb 2027
    'ace', // alphabetical fallback
    'water', // alphabetical fallback
  ])
})

test('compareGroupsByActivity handles missing activity and public actions / calls / wg activities', () => {
  const map = buildGroupActivityMap({
    publicActions: [
      {
        wg: 'health',
        reviewedAt: '2026-12-18T09:00:00.000Z',
        deadlineAt: '2027-01-20T12:00:00.000Z',
        openCount: 2,
      },
      {
        wg: 'cities',
        reviewedAt: '2026-12-18T09:00:00.000Z',
        deadlineAt: '2026-12-25T12:00:00.000Z',
        openCount: 1,
      },
    ],
    negotiationCalls: [
      {
        wg: 'ndcs',
        updatedAt: '2026-12-16T09:00:00.000Z',
        deadlineAt: '2027-01-10T23:59:00.000Z',
        openCount: 1,
      },
    ],
    wgActivities: [
      {
        wg: 'nature',
        at: '2026-12-17T09:00:00.000Z',
      },
    ],
    now: NOW,
  })

  assert.equal(map.get('health').latestActivityKind, 'submission')
  assert.equal(map.get('health').upcomingSubmissionCount, 2)
  assert.equal(map.get('cities').latestActivityKind, 'submission_notification')
  assert.equal(map.get('cities').latestActivityAt, '2026-12-18T12:00:00.000Z')
  assert.equal(map.get('ndcs').latestActivityKind, 'submission')
  assert.equal(map.get('nature').latestActivityKind, 'activity')

  const fallback = [
    { slug: 'water', name: 'Water' },
    { slug: 'ace', name: 'ACE' },
  ].sort(compareGroupsByActivity)
  assert.deepEqual(
    fallback.map((g) => g.slug),
    ['ace', 'water'],
  )
})

test('deduplicates filing and submission entries by slug and formats summaries cleanly', () => {
  const map = buildGroupActivityMap({
    filings: [
      {
        slug: 'f1',
        wg: 'finance',
        deadlineAt: '2027-01-22T22:59:00.000Z',
      },
      {
        slug: 'f1',
        wg: 'finance',
        deadlineAt: '2027-01-22T22:59:00.000Z',
      },
    ],
    now: NOW,
  })
  assert.equal(map.get('finance').upcomingSubmissionCount, 1)

  const ann = formatGroupActivity(
    {
      latestActivityAt: '2026-12-18T08:00:00.000Z',
      latestActivityKind: 'announcement',
      nextSubmissionAt: null,
      upcomingSubmissionCount: 0,
      nextEventAt: null,
    },
    NOW,
  )
  assert.equal(ann.kind, 'announcement')
  assert.equal(ann.label, 'Announcement · today')

  const subAlert = formatGroupActivity(
    {
      latestActivityAt: '2026-12-17T08:00:00.000Z',
      latestActivityKind: 'submission_notification',
      nextSubmissionAt: '2026-12-20T08:00:00.000Z',
      upcomingSubmissionCount: 1,
      nextEventAt: null,
    },
    NOW,
  )
  assert.equal(subAlert.kind, 'submission_notification')
  assert.equal(subAlert.label, 'Submission alert · yesterday')

  const upcoming = formatGroupActivity(map.get('finance'), NOW)
  assert.equal(upcoming.kind, 'upcoming_submission')
  assert.equal(upcoming.label, 'Submission closes 22 Jan 2027')

  const upcomingSub = formatUpcomingSubmission(map.get('finance'), NOW)
  assert.equal(upcomingSub.count, 1)
  assert.equal(upcomingSub.label, 'Submission closes 22 Jan 2027')

  assert.equal(formatGroupActivity(emptyGroupActivity(), NOW), null)
  assert.equal(formatUpcomingSubmission(emptyGroupActivity(), NOW), null)
})
