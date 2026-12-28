import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import {
  OPERATIONAL_GROUP_SLUGS,
  OPERATIONAL_TEAMS,
  WORKING_GROUP_SLUGS,
} from '../shared/workingGroups.js'

test('operational teams cover the Policy Team, Communications and the COYs', () => {
  assert.deepEqual(
    OPERATIONAL_TEAMS.map((team) => team.key),
    ['policy-team', 'communications', 'coys'],
  )
})

test('the Policy Team carries the Global Youth Statement logo', () => {
  const policy = OPERATIONAL_TEAMS.find((team) => team.key === 'policy-team')
  assert.equal(policy.logoAlt, 'Global Youth Statement logo')
  assert.ok(existsSync(new URL(`../public${policy.logo}`, import.meta.url)))
})

test('operational teams reuse existing groups and pages instead of inventing ones', () => {
  for (const slug of OPERATIONAL_GROUP_SLUGS) {
    assert.ok(WORKING_GROUP_SLUGS.has(slug), `${slug} is a known group`)
  }
  const coys = OPERATIONAL_TEAMS.find((team) => team.key === 'coys')
  assert.equal(coys.slug, 'coy')
  assert.deepEqual(
    coys.links.map((link) => link.href),
    ['/groups/coy', '/coys'],
  )
})

test('every operational team has a summary, and unknown contacts stay null (shown as TBC)', () => {
  for (const team of OPERATIONAL_TEAMS) {
    assert.ok(team.name && team.summary)
    assert.ok(team.contact === null || team.contact.href.startsWith('/'))
  }
  assert.equal(
    OPERATIONAL_TEAMS.find((team) => team.key === 'communications').contact,
    null,
  )
})
