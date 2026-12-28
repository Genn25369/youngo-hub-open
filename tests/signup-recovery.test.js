import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  parseRetryAfter,
  retryClockLabel,
  retryCountdown,
} from '../shared/retryAfter.js'
import { apiPost } from '../src/lib/api.js'

globalThis.React = React

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('Retry-After accepts delta seconds and HTTP dates, and ignores junk', () => {
  const now = Date.parse('2026-12-16T10:00:00Z')
  assert.equal(parseRetryAfter('120', now), 120)
  assert.equal(parseRetryAfter(' 0 ', now), 0)
  assert.equal(parseRetryAfter('Wed, 16 Dec 2026 10:05:00 GMT', now), 300)
  assert.equal(parseRetryAfter('Wed, 16 Dec 2026 09:00:00 GMT', now), 0)
  assert.equal(parseRetryAfter(null, now), null)
  assert.equal(parseRetryAfter('', now), null)
  assert.equal(parseRetryAfter('soon', now), null)
  assert.equal(parseRetryAfter('-5', now), null)
  // A broken header cannot lock the form for more than a day.
  assert.equal(parseRetryAfter('99999999', now), 86400)
})

test('retry countdown and clock label are human readable', () => {
  const now = Date.parse('2026-12-16T10:00:00Z')
  assert.equal(retryCountdown(now + 125_000, now), '2:05')
  assert.equal(retryCountdown(now + 400, now), '0:01')
  assert.equal(retryCountdown(now, now), null)
  assert.equal(retryCountdown(now - 1000, now), null)
  assert.equal(
    retryClockLabel(Date.parse('2026-12-16T13:30:00Z'), {
      timeZone: 'Europe/Berlin',
    }),
    '14:30 (Europe/Berlin)',
  )
})

test('a mocked 429 surfaces the server message, status and Retry-After seconds', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls += 1
    return new Response(
      JSON.stringify({
        error: {
          code: 'rate_limited',
          message:
            'Too many signup attempts. Keep this page open and try again in 12 minutes.',
        },
      }),
      {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '720' },
      },
    )
  })
  await assert.rejects(
    apiPost('/auth/register', { email: 'x@example.invalid' }),
    (error) => {
      assert.equal(error.status, 429)
      assert.equal(error.code, 'rate_limited')
      assert.equal(error.retryAfter, 720)
      assert.match(error.message, /Too many signup attempts/)
      return true
    },
  )
  // The client never retries on its own.
  assert.equal(calls, 1)
})

test('signup form guards duplicate submits, waits for Retry-After and never auto-resubmits', () => {
  const gate = source('src/components/AuthGate.jsx')
  assert.match(gate, /submittingRef\.current\) return/)
  assert.match(gate, /retryAt && Date\.now\(\) < retryAt\) return/)
  assert.match(gate, /err\?\.status === 429/)
  assert.match(gate, /Your answers are kept/)
  // No timer may call submitRegister: the only callers are the form submit.
  assert.equal((gate.match(/submitRegister/g) || []).length, 2)
  assert.doesNotMatch(gate, /setTimeout\([^)]*submit/i)
})

test('signup never writes form data or passwords to browser storage or logs', () => {
  for (const file of [
    'src/components/AuthGate.jsx',
    'src/components/auth/RegisterIndividualForm.jsx',
    'src/components/auth/RegisterOrgForm.jsx',
    'src/components/auth/helpers.js',
    'src/components/auth/shared.jsx',
    'src/components/MembershipMandateGate.jsx',
    'shared/retryAfter.js',
  ]) {
    const text = source(file)
    assert.doesNotMatch(text, /localStorage|sessionStorage|indexedDB/, file)
    assert.doesNotMatch(text, /console\.(log|info|debug|warn|error)/, file)
  }
})

test('changing a parent answer clears the dependent answer', () => {
  const gate = source('src/components/AuthGate.jsx')
  assert.match(gate, /isUnfcccAdmitted: value, youthAffiliation: ''/)
  assert.match(
    gate,
    /key === 'gender' && value !== 'Other' \? \{ genderOther: '' \}/,
  )
  // An "over 35" answer given on the individual path must not block an
  // organisation application after switching entity type.
  assert.match(gate, /!isOrg && form\.ageBand === '35_plus'/)
})

test('membership policy step is keyboard reachable, marks its end and explains Continue', async () => {
  const { MembershipMandateGate } =
    await import('../src/components/MembershipMandateGate.jsx')
  const html = renderToStaticMarkup(createElement(MembershipMandateGate, {}))
  assert.match(html, /id="mandate-continue-reason"/)
  assert.match(html, /until you open the full Membership Policy/)
  assert.match(
    html,
    /aria-disabled="true"[^>]*aria-describedby="mandate-continue-reason"|aria-describedby="mandate-continue-reason"[^>]*aria-disabled="true"/,
  )
  assert.match(html, /role="status"/)
  const gate = source('src/components/MembershipMandateGate.jsx')
  assert.match(gate, /role="region"/)
  assert.match(gate, /tabIndex=\{0\}/)
  assert.match(gate, /id="policy-end"/)
  assert.match(gate, /IntersectionObserver/)
  // Scrolling unlocks the checkbox only; Continue still needs the tick.
  assert.match(gate, /const canContinue = scrolledToEnd && checked/)
  const css = source('src/styles/parts/gates.css')
  assert.match(css, /\.mandatePolicy:focus-visible/)
})
