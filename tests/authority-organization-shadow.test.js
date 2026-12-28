import test from 'node:test'
import assert from 'node:assert/strict'
import { compareAuthority } from '../server/modules/authority/shadow.ts'
import {
  createAuthorityReviewPacket,
  checkAuthorityReview,
} from '../server/modules/authority/review.ts'

const seat = {
  id: 'seat-one',
  org_account_id: 'org-one',
  seat_role: 'owner',
  status: 'active',
  accepted_at: '2026-01-01T00:00:00Z',
  source_fingerprint: 'a'.repeat(64),
}
const report = (organizationSeats, role = 'member') =>
  compareAuthority(
    {
      account: {
        id: 'member-one',
        role,
        membership_track: 'network',
        constituency_work_status: 'not_applicable',
        membership_status: 'active',
        hub_access_status: 'active',
      },
      assignments: [],
      bodyScopes: [],
      organizationSeats,
    },
    new Date('2026-10-06T00:00:00Z'),
  )

test('NGO seat roles match scoped portal actions without constituency voting authority', () => {
  for (const [role, actions] of [
    ['owner', ['read', 'requests.write', 'seats.manage']],
    ['representative', ['read', 'requests.write']],
    ['viewer', ['read']],
    ['affiliate', []],
  ]) {
    const result = report([{ ...seat, seat_role: role }])
    assert.deepEqual(
      result.current.filter((cap) => cap.startsWith('ngo.')),
      actions.map((action) => `ngo.${action}:org-one`),
    )
    assert.equal(result.organizationCoverage, 'loaded')
    assert.equal(
      result.proposed.some((cap) => cap.startsWith('ngo.')),
      false,
    )
    assert.equal(
      result.current.some((cap) =>
        /vote|endorse|operational.participate/.test(cap),
      ),
      false,
    )
    assert.equal(result.authoritative, false)
    assert.equal(
      result.organizationSeats[0].disposition,
      role === 'affiliate'
        ? 'affiliation_without_portal_access'
        : 'missing_delegation_validity_and_provenance',
    )
  }
})
test('latest active affiliate masks older owner; inactive invitations cannot select a scope', () => {
  const result = report([
    seat,
    {
      ...seat,
      id: 'seat-two',
      org_account_id: 'org-two',
      seat_role: 'affiliate',
      accepted_at: '2026-02-01T00:00:00Z',
    },
    {
      ...seat,
      id: 'seat-three',
      status: 'invited',
      accepted_at: '2026-03-01T00:00:00Z',
    },
  ])
  assert.deepEqual(
    result.current.filter((cap) => cap.startsWith('ngo.')),
    [],
  )
  assert.equal(result.organizationSeats[1].selectedByCurrentResolver, true)
  for (const status of ['invited', 'requested', 'revoked', 'declined']) {
    assert.equal(
      report([{ ...seat, status }]).organizationSelection,
      'no_active_seat',
    )
  }
})
test('ambiguous latest seats remain an explicit blocker instead of guessing a scope', () => {
  const result = report([
    seat,
    { ...seat, id: 'seat-two', org_account_id: 'org-two' },
  ])
  assert.equal(result.organizationSelection, 'ambiguous_latest_active_seat')
  assert.ok(result.blockers.includes('ngo_current_scope_selection_ambiguous'))
  assert.deepEqual(
    result.current.filter((cap) => cap.startsWith('ngo.')),
    [],
  )
})
test('admin requires requested organization scope and is never a representative seat grant', () => {
  const result = report([seat], 'admin')
  assert.equal(result.organizationSelection, 'admin_requires_requested_scope')
  assert.equal(result.organizationSeats[0].selectedByCurrentResolver, false)
  assert.deepEqual(
    result.current.filter((cap) => cap.startsWith('ngo.')),
    ['ngo.manage_all'],
  )
})
test('review packets bind seat role, scope, status and acceptance while omitting private fields', () => {
  const original = createAuthorityReviewPacket(report([seat]))
  assert.ok(
    original.items.some((item) => item.subject === 'ngo_seats:seat-one'),
  )
  for (const change of [
    { seat_role: 'viewer' },
    { org_account_id: 'org-two' },
    { status: 'revoked' },
    { accepted_at: null },
    { source_fingerprint: 'b'.repeat(64) },
  ]) {
    const fresh = createAuthorityReviewPacket(report([{ ...seat, ...change }]))
    assert.equal(
      checkAuthorityReview(original.reviewTemplate, fresh).status,
      'stale',
    )
  }
  const serialized = JSON.stringify(
    report([
      {
        ...seat,
        email: 'private@example.invalid',
        name: 'Private Name',
        invite_token: 'secret-token',
      },
    ]),
  )
  for (const secret of [
    'private@example.invalid',
    'Private Name',
    'secret-token',
    'invite_token',
  ])
    assert.equal(serialized.includes(secret), false)
  assert.equal(
    report([{ ...seat, source_fingerprint: undefined }]).fingerprintCoverage,
    'partial',
  )
})
test('seat coverage distinguishes absent input from a loaded empty inventory', () => {
  assert.equal(report(undefined).organizationCoverage, 'not_loaded')
  assert.equal(report([]).organizationCoverage, 'loaded')
  assert.notEqual(report(undefined).snapshotId, report([]).snapshotId)
})

test('organisation review context identifies scope and resolver selection without exporting invitation or contact data', () => {
  const source = report([
    seat,
    {
      ...seat,
      id: 'newest',
      org_account_id: 'org-two',
      seat_role: 'affiliate',
      accepted_at: '2026-02-01',
    },
  ])
  Object.assign(source.organizationSeats[1], {
    invite_token: 'private-invitation',
    email: 'private@example.invalid',
    phone: 'private-phone',
  })
  const p = createAuthorityReviewPacket(source)
  const older = JSON.parse(
    p.items.find((item) => item.subject === 'ngo_seats:seat-one').context,
  )
  const selected = JSON.parse(
    p.items.find((item) => item.subject === 'ngo_seats:newest').context,
  )
  assert.equal(older.scopeId, 'org-one')
  assert.equal(older.sourceRole, 'owner')
  assert.equal(older.selectedByCurrentResolver, false)
  assert.equal(selected.scopeId, 'org-two')
  assert.equal(selected.sourceRole, 'affiliate')
  assert.equal(selected.selectedByCurrentResolver, true)
  assert.equal(selected.acceptedAt, '2026-02-01T00:00:00.000Z')
  assert.equal(selected.selection, 'latest_active_seat')
  for (const secret of [
    'private-invitation',
    'private@example.invalid',
    'private-phone',
  ])
    assert.equal(JSON.stringify(p).includes(secret), false)
})
