import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getWgSelfPaced } from '../src/content/jtOnboardingCourse.js'
import { getWgOnboarding } from '../src/content/wgOnboarding.js'
import { AGRICULTURE_SITE } from '../src/content/agricultureSite.js'
import { AGRICULTURE_ONBOARDING_COURSE } from '../src/content/agricultureOnboardingCourse.js'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

function localAsset(urlPath) {
  assert.equal(urlPath.startsWith('/wg/agriculture/'), true)
  const file = path.join(root, 'public', urlPath.replace(/^\//, ''))
  assert.equal(existsSync(file), true, file)
}

test('agriculture self-paced onboarding uses the archived working-group site', () => {
  const course = getWgSelfPaced('agriculture')
  assert.equal(course, AGRICULTURE_ONBOARDING_COURSE)
  assert.equal(getWgSelfPaced('unknown-group'), null)

  const ids = course.slides.map((slide) => slide.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(ids.at(-1), 'take-part')
  assert.ok(ids.includes('field'))

  const text = JSON.stringify(course)
  for (const phrase of [
    'Example Person 36',
    'Example Person 37',
    'Example Person 38',
    'Food & Agriculture Academy 2026',
    'COP31',
    'Sharm el-Sheikh',
  ]) {
    assert.match(
      text,
      new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    )
  }
  assert.doesNotMatch(text, /\S+@\S+\.\S+/)

  const photos = course.slides.find((slide) => slide.id === 'field')
  assert.equal(photos.layout, 'photos')
  assert.equal(photos.photos.length, 4)
  for (const photo of photos.photos) localAsset(photo.src)
})

test('agriculture archive keeps the public papers, sessions, and photographs', () => {
  assert.equal(AGRICULTURE_SITE.archivedOn, '2026-10-04')
  assert.equal(AGRICULTURE_SITE.publications.length, 9)
  assert.equal(AGRICULTURE_SITE.sessions.length, 9)
  assert.equal(AGRICULTURE_SITE.gallery.length, 26)
  assert.equal(
    AGRICULTURE_SITE.sessions.filter((session) => session.recordingUrl).length,
    6,
  )
  assert.equal(
    AGRICULTURE_SITE.sessions.filter((session) => session.registerUrl).length,
    3,
  )

  const driveIds = new Set()
  for (const paper of AGRICULTURE_SITE.publications) {
    const id = paper.url.match(/\/d\/([^/]+)\/view$/)?.[1]
    assert.ok(id, paper.label)
    assert.equal(driveIds.has(id), false)
    driveIds.add(id)
    localAsset(paper.cover)
  }
  for (const session of AGRICULTURE_SITE.sessions) localAsset(session.poster)
  for (const photo of AGRICULTURE_SITE.gallery) localAsset(photo.src)
  localAsset(AGRICULTURE_SITE.logo)

  const packed = JSON.stringify(AGRICULTURE_SITE)
  assert.doesNotMatch(packed, /gmail\.com|outlook\.com/)
})

test('agriculture rules keep the site norms beside the shared rules', () => {
  const { rules } = getWgOnboarding('agriculture')
  const conduct = rules.filter((rule) =>
    rule.startsWith('Follow the YOUNGO Code of Conduct'),
  )
  assert.equal(conduct.length, 1)
  assert.ok(rules.some((rule) => rule.includes('75% attendance')))
  assert.ok(
    rules.some((rule) => rule.startsWith('Credit collective publications')),
  )
})
