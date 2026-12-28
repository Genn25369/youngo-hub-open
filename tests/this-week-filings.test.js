import test from 'node:test'
import assert from 'node:assert/strict'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  mergeThisWeek,
  selectThisWeekFilings,
  filingSourceLabel,
} from '../shared/publicActions.js'
import { UNFCCC_FILINGS } from '../shared/unfcccFilings.js'

globalThis.React = React
const { ThisWeekList } = await import('../src/components/ThisWeek.jsx')

const now = Date.parse('2027-01-17T00:00:00Z')
const DAY = 86_400_000
const filing = {
  slug: 'fixture-filing',
  title: 'Fixture filing closes',
  wg: 'gender',
  owner: 'Women & Gender',
  portalCloseAt: '2027-01-20T22:59:00.000Z',
  portalUrl: 'https://submissions.unfccc.int/?cfsid=9999',
  linkLabel: 'Open the portal',
  summary: 'Fixture curated filing.',
}
const action = (title, deadlineAt, extra = {}) => ({
  title,
  workingGroup: { slug: 'gender', name: 'Women & Gender' },
  ownerTeam: 'Policy team',
  deadlineAt,
  deadlineZone: 'Europe/Berlin',
  reviewedAt: '2027-01-16T12:00:00Z',
  visibility: 'public',
  status: 'open',
  sourceUrl: 'https://example.org/source',
  nextActionUrl: 'https://example.org/action',
  nextActionLabel: 'Send inputs',
  ...extra,
})

test('a curated filing due within 7 days appears, labelled as its official source', () => {
  const [item] = selectThisWeekFilings([filing], now)
  assert.equal(item.title, 'Fixture filing closes')
  assert.equal(item.ownerTeam, 'Women & Gender')
  assert.equal(item.deadlineAt, '2027-01-20T22:59:00.000Z')
  assert.equal(item.deadlineZone, 'Europe/Berlin')
  assert.equal(item.sourceLabel, 'UNFCCC submission portal')
  assert.equal(item.sourceUrl, filing.portalUrl)
  assert.equal(item.nextActionUrl, filing.portalUrl)
  assert.equal(
    filingSourceLabel('https://unfccc.int/sites/default/files/call.pdf'),
    'UNFCCC documents (unfccc.int)',
  )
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
})

test('curated filings that are too far out, closed, undated, private or not open never appear', () => {
  const cases = [
    { portalCloseAt: new Date(now + 7 * DAY + 1000).toISOString() },
    { portalCloseAt: '2027-02-27T23:00:00.000Z' },
    { portalCloseAt: '2027-01-16T22:59:00.000Z' },
    { portalCloseAt: '2027-01-20T22:59:00' },
    { portalCloseAt: '2027-01-20' },
    { portalCloseAt: null },
    { visibility: 'member' },
    { visibility: 'draft' },
    { status: 'draft' },
    { status: 'drafting' },
    { status: 'internal_review' },
    { status: 'closed' },
    { summary: 'The portal call exists but is not open yet.' },
    { title: ' ' },
    { owner: '' },
    { owner: 'someone@example.org' },
    { portalUrl: null },
    { portalUrl: 'http://submissions.unfccc.int/?cfsid=1' },
    { portalUrl: 'https://user:pass@submissions.unfccc.int/' },
    { portalUrl: 'javascript:void(0)' },
  ]
  for (const patch of cases)
    assert.deepEqual(
      selectThisWeekFilings([{ ...filing, ...patch }], now),
      [],
      JSON.stringify(patch),
    )
  // Exactly seven days out still counts; the boundary is inclusive.
  assert.equal(
    selectThisWeekFilings(
      [{ ...filing, portalCloseAt: new Date(now + 7 * DAY).toISOString() }],
      now,
    ).length,
    1,
  )
})

test('the real curated catalogue: nothing is due within 7 days on 16 Dec 2026', () => {
  assert.deepEqual(
    selectThisWeekFilings(UNFCCC_FILINGS, Date.parse('2026-12-16T02:00:00Z')),
    [],
  )
  const january = selectThisWeekFilings(
    UNFCCC_FILINGS,
    Date.parse('2027-01-17T00:00:00Z'),
  )
  assert.deepEqual(
    january.map((item) => item.title),
    ['2027 SCF Forum views close'],
  )
  // Calls the catalogue marks "not open yet" stay out even inside the window.
  const late = selectThisWeekFilings(
    UNFCCC_FILINGS,
    Date.parse('2027-02-23T00:00:00Z'),
  ).map((item) => item.title)
  assert.ok(!late.includes('Finance work programme views close'))
  assert.ok(!late.includes('Veredas Dialogue organization views close'))
})

test('filings and Hub-reviewed actions merge, soonest first, at most three', () => {
  const actions = [
    action('Action in 5 days', '2027-01-22T10:00:00Z'),
    action('Action in 1 day', '2027-01-18T10:00:00Z'),
    action('Member-only action', '2027-01-17T10:00:00Z', {
      visibility: 'member',
    }),
    action('Draft action', '2027-01-17T11:00:00Z', { status: 'draft' }),
  ]
  const filings = [
    filing,
    {
      ...filing,
      title: 'Distant filing',
      portalCloseAt: '2027-03-01T00:00:00Z',
    },
    {
      ...filing,
      title: 'Closed filing',
      portalCloseAt: '2027-01-10T00:00:00Z',
    },
    { ...filing, title: 'Private filing', visibility: 'member' },
  ]
  const merged = mergeThisWeek(actions, filings, now)
  assert.deepEqual(
    merged.map((item) => item.title),
    ['Action in 1 day', 'Fixture filing closes', 'Action in 5 days'],
  )
  assert.equal(merged[0].sourceLabel, 'example.org')
  assert.doesNotMatch(
    JSON.stringify(merged),
    /Member-only|Draft action|Distant|Closed filing|Private filing/,
  )
  assert.equal(mergeThisWeek(actions, filings, now).length <= 3, true)
})

test('This week renders a curated filing with its source label', () => {
  const items = mergeThisWeek([], [filing], now)
  const html = renderToStaticMarkup(
    createElement(ThisWeekList, {
      items,
      now,
      directoryHref: '/about/working-groups',
    }),
  )
  assert.match(html, /UNFCCC submission portal/)
  assert.match(html, /Europe\/Berlin/)
  assert.match(html, /Women &amp; Gender/)
  assert.match(html, /Next action: Open the portal/)
})
