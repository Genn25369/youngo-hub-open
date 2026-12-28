import test from 'node:test'
import assert from 'node:assert/strict'
import { listOpenFilings } from '../shared/unfcccFilings.js'
import { assembleFeed } from '../server/lib/feed.js'

const now = new Date('2026-12-01T06:00:00Z')

test('open filings follow the portal close, soonest first', () => {
  const filings = listOpenFilings([], now)
  assert.deepEqual(
    filings.map((row) => row.slug),
    [
      'scf-forum-2027-views',
      'gst2-portal-close-2027',
      'finance-work-programme-portal-close-2027',
      'veredas-dialogue-organization-2027',
      'wim-excom-workplan-views-2027',
      'research-dialogue-themes-2027',
      'response-measures-sb66',
      'just-transition-mechanism-portal-close-2027',
      'gender-climate-portal-close-2027',
      'process-efficiency-views-2027',
      'observer-admission-views-2027',
      'article-6-8-glasgow-committee-11-2027',
      'trade-climate-dialogue-sb66-2027',
      'gender-workshop-reports-2027',
      'gender-evidence-base-a35-2027',
      'article-6-8-glasgow-committee-12-2027',
      'adaptation-framework-review-portal-close-2027',
      'mitigation-work-programme-sb66',
      'ace-action-plan-sb66',
    ],
  )
})

test('a calendar event links the filing to its working group page', () => {
  const filings = listOpenFilings(
    [
      {
        slug: 'just-transition-mechanism-portal-close-2027',
        title: 'Live title from the calendar',
        meetingUrl: 'https://submissions.unfccc.int/?cfsid=9',
      },
    ],
    now,
  )
  const row = filings.find(
    (item) => item.slug === 'just-transition-mechanism-portal-close-2027',
  )
  assert.equal(row.title, 'Live title from the calendar')
  assert.equal(
    row.calendarHref,
    '/calendar/just-transition-mechanism-portal-close-2027',
  )
  assert.equal(row.wg.slug, 'just-transition')
  assert.equal(row.portalUrl, 'https://submissions.unfccc.int/?cfsid=9')
  assert.equal(row.linkLabel, 'Read the decision')
})

test('dated filings drop after the portal close and undated SB66 items stay', () => {
  const after = listOpenFilings([], new Date('2027-10-01T00:00:00Z'))
  assert.deepEqual(
    after.map((row) => row.slug),
    ['mitigation-work-programme-sb66', 'ace-action-plan-sb66'],
  )
  const feed = assembleFeed(
    { events: [], submissions: [], council: [], announcements: [], coys: [] },
    now,
  )
  assert.equal(feed.filings.length, 19)
  assert.equal(feed.filings[0].slug, 'scf-forum-2027-views')
  assert.equal(feed.filings[0].wg.slug, 'finance')
  assert.equal(
    feed.filings.find((row) => row.slug === 'gst2-portal-close-2027').wg,
    null,
  )
  assert.equal(feed.filings.at(-1).deadlineAt, null)
})

const bySlug = (slug) =>
  listOpenFilings([], now).find((row) => row.slug === slug)

test('new December 2026 calls carry the right deadline, link and group', () => {
  const expected = {
    'scf-forum-2027-views': [
      '2027-01-22T22:59:00.000Z',
      'finance',
      'Call%20for%20submissions_2027%20SCF%20Forum_3Nov.pdf',
    ],
    'veredas-dialogue-organization-2027': [
      '2027-02-27T23:00:00.000Z',
      'finance',
      'cfsid=1568',
    ],
    'wim-excom-workplan-views-2027': [
      '2027-02-28T22:59:00.000Z',
      'loss-and-damage',
      'CMA8_10_WIM_JAR_SB65_auv.pdf',
    ],
    'article-6-8-glasgow-committee-11-2027': [
      '2027-03-31T21:59:00.000Z',
      'finance',
      'CMA8_16c_Article6.8_AUV.pdf',
    ],
    'trade-climate-dialogue-sb66-2027': [
      '2027-05-02T22:00:00.000Z',
      'finance',
      'cfsid=1571',
    ],
    'gender-evidence-base-a35-2027': [
      '2027-06-29T22:00:00.000Z',
      'gender',
      'cfsid=1556',
    ],
    'article-6-8-glasgow-committee-12-2027': [
      '2027-08-31T21:59:00.000Z',
      'finance',
      'CMA8_16c_Article6.8_AUV.pdf',
    ],
  }
  for (const [slug, [deadline, wg, link]] of Object.entries(expected)) {
    const row = bySlug(slug)
    assert.ok(row, slug)
    assert.equal(row.deadlineAt, deadline, slug)
    assert.equal(row.wg.slug, wg, slug)
    assert.ok(row.portalUrl.includes(link), slug)
  }
})

test('updated calls point at the open portal calls', () => {
  const response = bySlug('response-measures-sb66')
  assert.equal(response.deadlineAt, '2027-03-14T23:00:00.000Z')
  assert.equal(response.portalUrl, 'https://submissions.unfccc.int/?cfsid=1572')
  const research = bySlug('research-dialogue-themes-2027')
  assert.equal(research.deadlineAt, '2027-02-28T23:00:00.000Z')
  assert.equal(research.portalUrl, 'https://submissions.unfccc.int/?cfsid=1570')
  assert.equal(research.linkLabel, 'Open the portal')
})

test('a call with a future deadline is never labelled "Call closed"', () => {
  for (const slug of [
    'process-efficiency-views-2027',
    'observer-admission-views-2027',
  ]) {
    const row = bySlug(slug)
    assert.equal(row.deadlineAt, '2027-03-30T22:00:00.000Z')
    assert.notEqual(row.linkLabel, 'Call closed')
    assert.doesNotMatch(row.summary, /closed/i)
    assert.match(row.summary, /not open yet/)
  }
  for (const row of listOpenFilings([], now)) {
    if (row.deadlineAt && Date.parse(row.deadlineAt) > now.getTime())
      assert.notEqual(row.linkLabel, 'Call closed', row.slug)
  }
})
