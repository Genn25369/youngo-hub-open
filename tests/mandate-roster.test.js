import assert from 'node:assert/strict'
import test from 'node:test'
import {
  mandatesForEmail,
  plannedMandateActions,
} from '../server/lib/mandateRoster.js'
import { WORKING_GROUP_SLUGS } from '../shared/workingGroups.js'

const contact = (email, wgSlug) => ({
  email,
  name: 'Synthetic contact',
  kind: 'wg_contact',
  wgSlug,
})
const roster = {
  source: { year: 2026, version: 'synthetic-test-only' },
  mandates: [
    contact('adaptation@example.invalid', 'adaptation'),
    contact('dual@example.invalid', 'human-rights'),
    contact('dual@example.invalid', 'peace-and-security'),
    contact('otherdual@example.invalid', 'ach'),
    contact('otherdual@example.invalid', 'coy'),
    contact('pending@example.invalid', 'energy'),
    contact('terminated@example.invalid', 'energy'),
    contact('admin@example.invalid', 'energy'),
    {
      email: 'focal@example.invalid',
      name: 'Synthetic focal point',
      kind: 'focal_point',
    },
  ],
}
const plan = (account) => plannedMandateActions(account, roster)

test('synthetic roster has named mandates for recognized groups', () => {
  assert.equal(roster.source.year, 2026)
  for (const item of roster.mandates) {
    assert.match(item.email, /@example\.invalid$/)
    assert.ok(item.name)
    assert.ok(['focal_point', 'wg_contact'].includes(item.kind))
    if (item.kind === 'wg_contact')
      assert.ok(WORKING_GROUP_SLUGS.has(item.wgSlug))
  }
})
test('roster lookup is case-insensitive and supports dual mandates', () => {
  assert.equal(
    mandatesForEmail('ADAPTATION@example.invalid', roster)[0].wgSlug,
    'adaptation',
  )
  assert.deepEqual(
    mandatesForEmail('dual@example.invalid', roster)
      .map((item) => item.wgSlug)
      .sort(),
    ['human-rights', 'peace-and-security'],
  )
  assert.deepEqual(
    mandatesForEmail('otherdual@example.invalid', roster)
      .map((item) => item.wgSlug)
      .sort(),
    ['ach', 'coy'],
  )
  assert.equal(mandatesForEmail('nobody@example.invalid', roster).length, 0)
})
test('mandate is pending until the inbox is confirmed', () => {
  const result = plan({
    email: 'pending@example.invalid',
    role: 'member',
    membership_status: 'registered',
  })
  assert.equal(result.matched, true)
  assert.equal(result.fields, null)
  assert.equal(result.claims[0].status, 'pending_email')
})
test('confirmed roster email plans CP role and WG assignment', () => {
  const result = plan({
    email: 'adaptation@example.invalid',
    role: 'member',
    membership_status: 'registered',
    email_verified_at: '2026-09-15T00:00:00.000Z',
  })
  assert.equal(result.matched, true)
  assert.equal(result.fields.role, 'wg_contact')
  assert.equal(result.fields.verified_by, 'mandate_roster_2026')
  assert.deepEqual(result.wgAssignments, [
    { wgSlug: 'adaptation', role: 'contact', status: 'active' },
  ])
})
test('focal-point emails take the constituency role', () => {
  const result = plan({
    email: 'focal@example.invalid',
    role: 'member',
    emailVerifiedAt: '2026-09-15T00:00:00.000Z',
  })
  assert.equal(result.fields.role, 'focal_point')
  assert.equal(result.wgAssignments.length, 0)
})
test('terminated accounts are not self-verified', () => {
  const result = plan({
    email: 'terminated@example.invalid',
    role: 'member',
    membership_status: 'terminated',
    email_verified_at: '2026-09-15T00:00:00.000Z',
  })
  assert.equal(result.fields, null)
  assert.equal(result.blocked, 'terminated')
  assert.equal(result.claims[0].status, 'blocked')
})
test('admin and organisation admin roles are not overwritten', () => {
  for (const role of ['admin', 'ngo_admin']) {
    const result = plan({
      email: 'admin@example.invalid',
      role,
      email_verified_at: '2026-09-15T00:00:00.000Z',
    })
    assert.equal(result.fields.role, role)
    assert.equal(result.wgAssignments[0].wgSlug, 'energy')
  }
})
