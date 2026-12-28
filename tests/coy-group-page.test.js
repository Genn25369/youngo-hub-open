import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { COY21, COY_ABOUT, COY_GET_INVOLVED } from '../src/content/coyAbout.js'
import { getWgOnboarding } from '../src/content/wgOnboarding.js'

const fixtures = JSON.parse(readFileSync('data/fixtures.json', 'utf8'))
const group = fixtures.groups.find((item) => item.slug === 'coy')

test('the COY group describes the Conference of Youth, with its logo', () => {
  assert.match(group.focusLine, /Conference|COY|gathering/)
  assert.doesNotMatch(group.focusLine, /Global Youth Statement/)
  assert.ok(group.logo && existsSync(`public${group.logo}`))
  assert.match(COY_ABOUT.body.join(' '), /2005/)
})

test('COY21 is described as having happened, with only published facts', () => {
  assert.equal(COY21.dates, '5–7 November 2026')
  assert.equal(COY21.place, 'Antalya, Türkiye')
  const text = JSON.stringify([group, getWgOnboarding('coy'), COY21])
  assert.doesNotMatch(text, /on-the-ground pilot|still being finalised/i)
  assert.doesNotMatch(text, /50,000|500\+ on-site/i)
})

test('get-involved paths only publish example inboxes', () => {
  for (const path of COY_GET_INVOLVED) {
    assert.match(path.email, /^contact-\d+@example\.org$/)
  }
})
