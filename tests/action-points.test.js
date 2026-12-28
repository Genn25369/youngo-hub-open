import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  deadlineFromText,
  applyLinkFromText,
  isCallAnnouncement,
  openCalls,
} from '../server/lib/actionPoints.js'

describe('Action points: call deadlines', () => {
  it('reads CET deadlines written in the post text', () => {
    assert.equal(
      deadlineFromText('🗓️ Application deadline: 30 December 2026, 23:59 CET'),
      '2026-12-30T22:59:00.000Z',
    )
    assert.equal(
      deadlineFromText('📅 Deadline: 30 December 2026, 23:59 CET'),
      '2026-12-30T22:59:00.000Z',
    )
  })

  it('reads UTC deadlines written as "until the 25th"', () => {
    assert.equal(
      deadlineFromText(
        'Applications are open until the 25th December 2026 at 23:59 hrs UTC.',
      ),
      '2026-12-25T23:59:00.000Z',
    )
  })

  it('returns null when the text has no deadline', () => {
    assert.equal(deadlineFromText('Send me a direct message.'), null)
  })

  it('finds the application link', () => {
    assert.equal(
      applyLinkFromText(
        '👉 Apply here: https://forms.gle/Example0000000024\n\nThanks',
      ),
      'https://forms.gle/Example0000000024',
    )
  })

  it('recognises calls but not DMP consultation calls', () => {
    assert.equal(
      isCallAnnouncement({
        slug: 'agri-wg-contact-points-call-2027',
        title: 'Call for Contact Points',
      }),
      true,
    )
    assert.equal(
      isCallAnnouncement({
        slug: 'reforms-fp-mandate-epg-final-dmp-call-20261220',
        title: 'Final DMP Consultation Call',
      }),
      false,
    )
    assert.equal(
      isCallAnnouncement({
        slug: 'gender-wg-cop31-debrief-invitation',
        title: 'COP31 Debrief',
      }),
      false,
    )
  })

  it('prefers structured fields and drops calls past their deadline', () => {
    const now = new Date('2026-12-25T16:00:00Z')
    const calls = openCalls(
      [
        {
          slug: 'a-call',
          title: 'Call A',
          body: 'Deadline: 30 December 2026, 23:59 CET',
          ctaDeadlineAt: '2026-12-28T10:00:00Z',
          ctaUrl: 'https://example.org/a',
        },
        {
          slug: 'b-call',
          title: 'Call B',
          body: 'Applications are open until the 25th December 2026 at 23:59 hrs UTC.',
        },
        {
          slug: 'c-call',
          title: 'Call C',
          body: '',
          ctaDeadlineAt: '2026-12-20T10:00:00Z',
        },
        { slug: 'd-call', title: 'Call D', body: 'Join us.' },
      ],
      now,
    )
    assert.deepEqual(
      calls.map((c) => c.slug),
      ['b-call', 'a-call', 'd-call'],
    )
    const a = calls.find((c) => c.slug === 'a-call')
    assert.equal(a.deadlineAt, '2026-12-28T10:00:00.000Z')
    assert.equal(a.deadlineSource, 'field')
    assert.equal(a.applyUrl, 'https://example.org/a')
    assert.equal(calls.find((c) => c.slug === 'b-call').deadlineSource, 'text')
  })
})
