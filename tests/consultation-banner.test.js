import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  HUB_CONSULTATION_SESSIONS,
  consultationBannerLinks,
  nextVerifiedSession,
} from '../shared/consultationBanner.js'

test('consultation banner offers Join only for a verified upcoming session', () => {
  const now = Date.parse('2026-12-16T00:00:00Z')
  assert.equal(nextVerifiedSession(HUB_CONSULTATION_SESSIONS, now), null)
  assert.deepEqual(
    consultationBannerLinks(HUB_CONSULTATION_SESSIONS, now).links.map(
      (l) => l.label,
    ),
    ['Read the recap', 'Consultation archive'],
  )
  const future = [
    {
      label: 'Session 3',
      startsAt: '2027-01-20T10:00:00Z',
      href: '/consultation',
      verified: true,
    },
  ]
  assert.equal(
    consultationBannerLinks(future, now).links[1].label,
    'Join session 3',
  )
  const unverified = [{ ...future[0], verified: false }]
  assert.equal(
    consultationBannerLinks(unverified, now).links[1].label,
    'Consultation archive',
  )
  // Before the September sessions the old behaviour still holds.
  assert.equal(
    consultationBannerLinks(
      HUB_CONSULTATION_SESSIONS,
      Date.parse('2026-09-08T00:00:00Z'),
    ).links[1].label,
    'Join session 2',
  )
  const site = readFileSync(
    new URL('../src/pages/site/PublicSite.jsx', import.meta.url),
    'utf8',
  )
  assert.doesNotMatch(site, /Join session 2/)
  assert.match(site, /consultationBannerLinks\(\)/)
})
