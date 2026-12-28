import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  isCallAnnouncement,
  unfcccDeadlines,
} from '../server/lib/actionPoints.js'
import { UNFCCC_FILINGS } from '../shared/unfcccFilings.js'
import {
  bonnLabel,
  collectItems,
  deadlineIcs,
  groupByTime,
  matchesSearch,
  nextDeadline,
  plainDeadline,
  timeGroupFor,
  typeFor,
} from '../shared/actionPointList.js'

describe('Action points Phase 1: call matching', () => {
  it('catches invitations to join a team', () => {
    assert.equal(
      isCallAnnouncement({
        slug: 'jtwg-contact-points-selection-team',
        title: 'JTWG Contact Points: join the Selection Team',
      }),
      true,
    )
    assert.equal(
      isCallAnnouncement({
        slug: 'after-cop31-join-the-youngo-reforms-team',
        title: 'After COP31: join the YOUNGO Reforms Team',
      }),
      true,
    )
  })

  it('still leaves out DMP posts and ordinary invitations', () => {
    for (const [slug, title] of [
      [
        'dmp-alert-fp-mandate-epg-2026-reforms',
        'DMP ALERT: YOUNGO DECISION PROPOSAL',
      ],
      ['dmp-closed-fp-mandate-epg-2026-reforms', 'DMP Closed: join the team'],
      [
        'reforms-fp-mandate-epg-final-dmp-call-20261220',
        'Final DMP Consultation Call',
      ],
      [
        'cop31-decoded-from-global-talks-to-local-youth-action',
        'Join us for Decoding COP31!',
      ],
    ])
      assert.equal(isCallAnnouncement({ slug, title }), false, slug)
  })
})

describe('Action points Phase 1: UNFCCC filings', () => {
  const now = new Date('2026-12-26T00:00:00Z')
  it('lists every open filing, even without a calendar event', () => {
    const items = unfcccDeadlines([], now)
    assert.equal(items.length, UNFCCC_FILINGS.length)
    assert.equal(items.length, 19)
  })

  it('assigns each filing to its working group, or to its owner team', () => {
    const items = unfcccDeadlines([], now)
    const finance = items.find((i) => i.slug === 'scf-forum-2027-views')
    assert.equal(finance.wg, 'finance')
    assert.equal(finance.wgLabel, 'Finance & Markets')
    assert.equal(finance.assignedTo, 'working_group')
    const gst = items.find((i) => i.slug === 'gst2-portal-close-2027')
    assert.equal(gst.wg, null)
    assert.equal(gst.wgLabel, 'Policy')
    const undated = items.find((i) => i.slug === 'ace-action-plan-sb66')
    assert.equal(undated.deadlineAt, null)
  })

  it('drops filings whose deadline has passed', () => {
    const items = unfcccDeadlines([], new Date('2027-02-01T00:00:00Z'))
    assert.ok(!items.some((i) => i.slug === 'scf-forum-2027-views'))
  })
})

describe('Action points Phase 1: time groups and words', () => {
  const now = new Date('2026-12-26T12:00:00').getTime()
  const at = (days, hours = 12) => {
    const d = new Date(now)
    d.setDate(d.getDate() + days)
    d.setHours(hours, 0, 0, 0)
    return d.toISOString()
  }

  it('sorts items into Overdue, This week, Later and No deadline', () => {
    assert.equal(timeGroupFor(at(-1), now), 'overdue')
    assert.equal(timeGroupFor(at(0, 18), now), 'week')
    assert.equal(timeGroupFor(at(7), now), 'week')
    assert.equal(timeGroupFor(at(8), now), 'later')
    assert.equal(timeGroupFor(null, now), 'none')
  })

  it('lists each item once', () => {
    const call = { id: 'call:a', kind: 'call', title: 'A' }
    const items = collectItems({
      dueSoon: [call],
      calls: [call],
      unfccc: [{ id: 'unfccc:x', kind: 'unfccc', title: 'X' }],
      renewal: [{ id: 'renewal', kind: 'renewal' }],
      onboarding: [{ id: 'course', kind: 'onboarding' }],
    })
    assert.deepEqual(
      items.map((i) => i.id),
      ['call:a', 'unfccc:x'],
    )
  })

  it('groups and orders by deadline', () => {
    const groups = groupByTime(
      [
        { id: '1', deadlineAt: at(10) },
        { id: '2', deadlineAt: at(3) },
        { id: '3', deadlineAt: at(2) },
        { id: '4', deadlineAt: null },
        { id: '5', deadlineAt: at(-2) },
      ],
      now,
    )
    assert.deepEqual(
      groups.week.map((i) => i.id),
      ['3', '2'],
    )
    assert.deepEqual(
      groups.later.map((i) => i.id),
      ['1'],
    )
    assert.deepEqual(
      groups.none.map((i) => i.id),
      ['4'],
    )
    assert.deepEqual(
      groups.overdue.map((i) => i.id),
      ['5'],
    )
  })

  it('writes deadlines in plain words', () => {
    assert.equal(plainDeadline(at(3), now), 'Closes in 3 days')
    assert.equal(plainDeadline(at(1), now), 'Closes tomorrow')
    assert.equal(plainDeadline(at(2), now, 'Due'), 'Due in 2 days')
    assert.equal(plainDeadline(at(-2), now), '2 days overdue')
    assert.equal(plainDeadline(null, now), null)
  })

  it('finds the next deadline ahead', () => {
    const next = nextDeadline(
      [
        { id: 'past', deadlineAt: at(-1) },
        { id: 'later', deadlineAt: at(9) },
        { id: 'soon', deadlineAt: at(2) },
      ],
      now,
    )
    assert.equal(next.id, 'soon')
  })

  it('labels types clearly', () => {
    assert.equal(typeFor({ kind: 'call' }).label, 'Call')
    assert.equal(typeFor({ kind: 'unfccc' }).label, 'Submission')
    assert.equal(typeFor({ kind: 'decision' }).label, 'Decide')
    assert.equal(typeFor({ kind: 'task' }).label, 'Do')
  })

  it('searches title, group and type', () => {
    const item = {
      kind: 'unfccc',
      title: 'Gender evidence base',
      wgLabel: 'Women & Gender',
    }
    assert.equal(matchesSearch(item, 'gender'), true)
    assert.equal(matchesSearch(item, 'submission'), true)
    assert.equal(matchesSearch(item, 'oceans'), false)
  })

  it('shows Bonn time next to the deadline', () => {
    const label = bonnLabel('2026-12-30T22:59:00.000Z')
    assert.match(label, /^\((Bonn: 23:59 CET|UTC: 22:59)\)$/)
  })

  it('builds a calendar file for a deadline', () => {
    const ics = deadlineIcs(
      {
        id: 'call:a',
        kind: 'call',
        title: 'Call A, apply',
        deadlineAt: '2026-12-30T22:59:00.000Z',
      },
      'https://forms.gle/x',
    )
    assert.match(ics, /BEGIN:VEVENT/)
    assert.match(ics, /DTEND:20261230T225900Z/)
    assert.match(ics, /SUMMARY:Apply: Call A\\, apply/)
    assert.match(ics, /URL:https:\/\/forms.gle\/x/)
  })
})
