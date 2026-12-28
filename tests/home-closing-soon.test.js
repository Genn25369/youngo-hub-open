import test from 'node:test'
import assert from 'node:assert/strict'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { listOpenFilings } from '../shared/unfcccFilings.js'

// The test loader compiles JSX with the classic transform.
globalThis.React = React
const { ClosingSoonCards, FilingList } =
  await import('../src/components/FilingList.jsx')

const now = new Date('2026-12-12T12:00:00Z')
const filings = listOpenFilings([], now)

test('Home renders at most four Closing soon cards, soonest first', () => {
  assert.ok(filings.length > 4)
  const html = renderToStaticMarkup(
    createElement(ClosingSoonCards, { filings, now, labelledBy: 'x' }),
  )
  assert.equal((html.match(/class="filingCard[ "]/g) || []).length, 4)
  assert.equal((html.match(/is-next/g) || []).length, 1)
  assert.match(html, /Next up · in \d+d/)
  assert.match(html, /filingCardSummary/)
  assert.match(html, /Open portal|portal/i)
  assert.doesNotMatch(html, /Sign-off|Draft /)
  const first = filings.filter((f) => f.deadlineAt)[0]
  assert.ok(html.indexOf(first.title.replace(/&/g, '&amp;')) > -1)
})

test('/submissions still renders every filing in the full list', () => {
  const html = renderToStaticMarkup(
    createElement(FilingList, { filings, labelledBy: 'x' }),
  )
  assert.equal((html.match(/<li[ >]/g) || []).length, filings.length)
})

test('Home links to /submissions with the total count', async () => {
  const { readFileSync } = await import('node:fs')
  const home = readFileSync(
    new URL('../src/pages/Home.jsx', import.meta.url),
    'utf8',
  )
  assert.match(home, /All \{data\.filings\.length\} submissions/)
  assert.match(home, /<ClosingSoonCards/)
  assert.doesNotMatch(home, /<FilingList/)
})
