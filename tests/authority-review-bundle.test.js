import test from 'node:test'
import assert from 'node:assert/strict'
import { compareAuthority } from '../server/modules/authority/shadow.ts'
import { createAuthorityReviewBundle } from '../server/modules/authority/reviewBundle.ts'
import { createAuthorityReviewPacket } from '../server/modules/authority/review.ts'

function report(id, status = 'active', time = new Date('2026-10-06')) {
  return compareAuthority(
    {
      account: {
        id,
        role: 'member',
        membership_track: 'constituency_work',
        constituency_work_status: 'active',
        membership_status: status,
        hub_access_status: 'active',
      },
      bodyScopes: [],
      organizationSeats: [],
      connectorSource: {
        demoAccount: false,
        individual: true,
        emailVerified: true,
        operatorAllowlisted: false,
        claims: [],
      },
      assignments: [
        {
          id: `${id}-grant`,
          scope_type: 'working_group',
          scope_id: 'finance',
          role: 'contact',
          status: 'active',
          starts_at: '2026-01-01',
          ends_at: null,
          assigned_by: null,
          evidence_present: false,
          source_fingerprint: 'a'.repeat(64),
        },
      ],
    },
    time,
  )
}
test('bundle groups repeated differences with exact per-account review references', () => {
  const bundle = createAuthorityReviewBundle([report('two'), report('one')])
  assert.equal(bundle.summary.accountsWithDifferences, 2)
  assert.deepEqual(
    bundle.accounts.map((row) => row.accountId),
    ['one', 'two'],
  )
  const issue = bundle.agenda.find(
    (row) => row.subject === 'missing_validity_end',
  )
  assert.equal(issue.occurrences, 2)
  assert.deepEqual(issue.accountIds, ['one', 'two'])
  assert.equal(bundle.authoritative, false)
  assert.equal(bundle.cutoverSupported, false)
  assert.ok(bundle.inventoryGaps.includes('route_specific_direct_role_checks'))
})

test('bundle distinguishes affected memberships from repeated assignment details', () => {
  const source = report('one', 'registered')
  const bundle = createAuthorityReviewBundle([
    {
      ...source,
      grants: [
        source.grants[0],
        { ...source.grants[0], sourceId: 'other-grant' },
      ],
    },
  ])
  const membership = bundle.agenda.find(
    (item) =>
      item.kind === 'membership_issue' &&
      item.subject === 'membership_status_not_eligible',
  )
  assert.equal(membership.occurrences, 1)
  assert.deepEqual(membership.accountIds, ['one'])
  const appointment = bundle.agenda.find(
    (item) =>
      item.kind === 'assignment_detail' &&
      item.subject === 'appointment_evidence_missing',
  )
  assert.equal(appointment.occurrences, 2)
  assert.deepEqual(appointment.accountIds, ['one'])
  assert.ok(
    bundle.agenda.some(
      (item) =>
        item.kind === 'assignment_issue' &&
        item.subject === 'membership_ineligible',
    ),
  )
  assert.equal(bundle.reviewStatus, 'unreviewed')
  assert.equal(bundle.cutoverSupported, false)
})
test('bundle binding is order-independent and stales when a member source changes', () => {
  const first = createAuthorityReviewBundle([report('one'), report('two')])
  assert.equal(
    first.bundleId,
    createAuthorityReviewBundle([
      report('two'),
      report('one', 'active', new Date('2026-10-07')),
    ]).bundleId,
  )
  assert.notEqual(
    first.bundleId,
    createAuthorityReviewBundle([report('one', 'expired'), report('two')])
      .bundleId,
  )
  assert.notEqual(
    first.bundleId,
    createAuthorityReviewBundle([report('one')]).bundleId,
  )
})
test('bundle rejects duplicate accounts and mixed policy generations', () => {
  assert.throws(
    () => createAuthorityReviewBundle([report('one'), report('one')]),
    /Duplicate account/,
  )
  assert.throws(
    () =>
      createAuthorityReviewBundle([
        report('one'),
        { ...report('two'), policyVersion: 'older-policy' },
      ]),
    /Mixed policy/,
  )
})
test('empty bundle and coverage gaps cannot be mistaken for release approval', () => {
  const bundle = createAuthorityReviewBundle([])
  assert.equal(bundle.summary.accounts, 0)
  assert.equal(bundle.cutoverSupported, false)
  const missing = {
    ...report('one'),
    connector: { ...report('one').connector, coverage: 'not_loaded' },
    organizationCoverage: 'not_loaded',
    fingerprintCoverage: 'partial',
  }
  const agenda = createAuthorityReviewBundle([missing]).agenda
  assert.equal(agenda.filter((row) => row.kind === 'coverage_gap').length, 3)
})

test('every agenda occurrence resolves to an exact packet and source review item', () => {
  const first = report('one', 'registered')
  const second = report('two')
  second.organizationSeats = [
    {
      source: 'ngo_seats',
      sourceId: 'seat',
      disposition: 'missing_delegation_validity_and_provenance',
    },
  ]
  second.connector = { ...second.connector, coverage: 'not_loaded' }
  second.organizationCoverage = 'not_loaded'
  second.fingerprintCoverage = 'partial'
  const reports = [first, second]
  const packets = new Map(
    reports.map((value) => [
      value.accountId,
      createAuthorityReviewPacket(value),
    ]),
  )
  const bundle = createAuthorityReviewBundle(reports)
  assert.equal(bundle.schemaVersion, 'authority-review-bundle-v2')
  for (const topic of bundle.agenda) {
    assert.equal(topic.reviewReferences.length, topic.occurrences)
    assert.deepEqual(
      [...new Set(topic.reviewReferences.map((ref) => ref.accountId))].sort(),
      topic.accountIds,
    )
    for (const ref of topic.reviewReferences) {
      const packet = packets.get(ref.accountId)
      assert.equal(ref.packetId, packet.packetId)
      const item = packet.items.find((item) => item.id === ref.itemId)
      assert.ok(item)
      assert.equal(ref.source, item.source)
      assert.equal(ref.subject, item.subject)
      if (topic.kind === 'assignment_detail')
        assert.ok(JSON.parse(item.context).issues.includes(topic.subject))
      if (topic.kind === 'coverage_gap') assert.equal(item.kind, 'coverage')
    }
  }
})

test('repeated issues on one account retain each distinct source reference', () => {
  const source = report('one', 'registered')
  source.grants.push({ ...source.grants[0], sourceId: 'other-grant' })
  const bundle = createAuthorityReviewBundle([source])
  const issue = bundle.agenda.find(
    (item) =>
      item.kind === 'assignment_detail' &&
      item.subject === 'appointment_evidence_missing',
  )
  assert.equal(issue.occurrences, 2)
  assert.equal(new Set(issue.reviewReferences.map((ref) => ref.itemId)).size, 2)
  assert.deepEqual(issue.reviewReferences.map((ref) => ref.subject).sort(), [
    'one-grant',
    'other-grant',
  ])
  const reversed = { ...source, grants: [...source.grants].reverse() }
  assert.deepEqual(createAuthorityReviewBundle([reversed]), bundle)
})

test('changed diagnostic evidence invalidates both bundle and occurrence packet bindings', () => {
  const original = report('one', 'registered')
  const changed = structuredClone(original)
  changed.grants[0].issues = changed.grants[0].issues.filter(
    (issue) => issue !== 'appointment_evidence_missing',
  )
  const first = createAuthorityReviewBundle([original])
  const next = createAuthorityReviewBundle([changed])
  assert.notEqual(first.bundleId, next.bundleId)
  assert.notEqual(first.accounts[0].packetId, next.accounts[0].packetId)
  assert.equal(
    next.agenda.some((item) => item.subject === 'appointment_evidence_missing'),
    false,
  )
  assert.equal(next.cutoverSupported, false)
})
