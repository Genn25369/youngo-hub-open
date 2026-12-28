import test from 'node:test'
import assert from 'node:assert/strict'
import { compareAuthority } from '../server/modules/authority/shadow.ts'
import {
  createAuthorityReviewPacket,
  checkAuthorityReview,
} from '../server/modules/authority/review.ts'
import { parseShadowArgs } from '../scripts/admin/authority-shadow.mjs'

const now = new Date('2026-10-06T12:00:00Z')
const account = {
  id: 'synthetic',
  role: 'member',
  membership_track: 'constituency_work',
  constituency_work_status: 'active',
  membership_status: 'active',
  hub_access_status: 'active',
}
const row = {
  id: 'grant',
  scope_type: 'working_group',
  scope_id: 'finance',
  role: 'contact',
  status: 'active',
  starts_at: '2026-01-01T00:00:00Z',
  ends_at: '2026-12-01T00:00:00Z',
  assigned_by: 'appointer',
  evidence_present: true,
  source_fingerprint: 'a'.repeat(64),
}
function packet(changes = {}, time = now, accountChanges = {}) {
  return createAuthorityReviewPacket(
    compareAuthority(
      {
        account: { ...account, ...accountChanges },
        assignments: [{ ...row, ...changes }],
        bodyScopes: ['finance'],
      },
      time,
    ),
  )
}
function review(p = packet()) {
  return {
    ...p.reviewTemplate,
    reviewerReference: 'synthetic-reviewer',
    decisions: p.items.map((item) => ({
      itemId: item.id,
      decision: ['blocker', 'coverage'].includes(item.kind)
        ? 'acknowledged_unresolved'
        : 'needs_evidence',
      rationale: 'Synthetic reviewed mapping rationale.',
      evidenceReferences: ['synthetic-policy-reference'],
    })),
  }
}

test('review packets remain stable across unchanged snapshots and require manual completion', () => {
  const first = packet(),
    later = packet({}, new Date('2026-10-07T12:00:00Z'))
  assert.equal(first.packetId, later.packetId)
  assert.equal(first.snapshotId, later.snapshotId)
  assert.equal(
    checkAuthorityReview(first.reviewTemplate, first).status,
    'incomplete',
  )
  assert.equal(first.cutoverSupported, false)
})
test('source edits and changed membership invalidate earlier review records', () => {
  const original = packet(),
    record = review(original)
  for (const changed of [
    packet({ source_fingerprint: 'b'.repeat(64) }),
    packet({ role: 'lead' }),
    packet({}, now, { membership_status: 'renewal_due' }),
  ]) {
    assert.notEqual(changed.packetId, original.packetId)
    assert.equal(checkAuthorityReview(record, changed).status, 'stale')
  }
})

test('review packets bind appointment issues even when lifecycle failure masks the primary disposition', () => {
  const changes = {
    membership_status: 'registered',
    constituency_work_status: 'pending_onboarding',
  }
  const original = packet(
    { ends_at: null, evidence_present: false, assigned_by: null },
    now,
    changes,
  )
  const complete = packet({}, now, changes)
  const originalGrant = original.items.find((item) => item.subject === row.id)
  const completeGrant = complete.items.find((item) => item.subject === row.id)
  assert.equal(
    JSON.parse(originalGrant.context).disposition,
    'membership_ineligible',
  )
  assert.equal(
    JSON.parse(completeGrant.context).disposition,
    'membership_ineligible',
  )
  assert.ok(
    JSON.parse(originalGrant.context).issues.includes(
      'appointment_evidence_missing',
    ),
  )
  assert.equal(
    JSON.parse(completeGrant.context).issues.includes(
      'appointment_evidence_missing',
    ),
    false,
  )
  assert.deepEqual(original.proposed, complete.proposed)
  assert.notEqual(original.packetId, complete.packetId)
  assert.equal(checkAuthorityReview(review(original), complete).status, 'stale')
  assert.ok(
    original.items.some((item) => item.subject === 'membership:eligibility'),
  )
  assert.equal(original.cutoverSupported, false)
})
test('expiry invalidates review even when no source record has been edited', () => {
  const original = packet(),
    expired = packet({}, new Date('2026-12-01T00:00:00Z'))
  assert.equal(original.snapshotId === expired.snapshotId, false)
  assert.equal(checkAuthorityReview(review(original), expired).status, 'stale')
})
test('recorded review data never proves identity, resolves blockers or grants access', () => {
  const result = checkAuthorityReview(review(), packet())
  assert.equal(result.status, 'recorded')
  assert.equal(result.authorizationVerified, false)
  assert.equal(result.authoritative, false)
  assert.equal(result.cutoverSupported, false)
  assert.ok(result.unresolvedBlockers.length)
  assert.equal(result.capabilities, undefined)
})
test('unknown, duplicate, omitted and undocumented decisions are rejected', () => {
  const p = packet(),
    base = review(p)
  for (const decisions of [
    base.decisions.slice(1),
    [...base.decisions, base.decisions[0]],
    [...base.decisions, { ...base.decisions[0], itemId: 'unknown' }],
    base.decisions.map((item) => ({ ...item, evidenceReferences: [] })),
    base.decisions.map((item) => ({ ...item, rationale: '' })),
  ])
    assert.notEqual(
      checkAuthorityReview({ ...base, decisions }, p).status,
      'recorded',
    )
  assert.equal(
    checkAuthorityReview({ ...base, decisions: 'invalid' }, p).status,
    'invalid',
  )
  assert.equal(checkAuthorityReview(null, p).status, 'invalid')
})
test('a review cannot approve an unresolved blocker or bypass fingerprint coverage', () => {
  const p = packet(),
    base = review(p)
  assert.equal(
    checkAuthorityReview(
      {
        ...base,
        decisions: base.decisions.map((item) => ({
          ...item,
          decision: 'accept_proposed',
        })),
      },
      p,
    ).status,
    'incomplete',
  )
  const partial = packet({ source_fingerprint: undefined })
  assert.ok(
    checkAuthorityReview(review(partial), partial).issues.includes(
      'source_fingerprints_incomplete',
    ),
  )
})
test('review files require one explicitly selected account', () => {
  assert.throws(() => parseShadowArgs(['--all', '--review', 'review.json']))
  assert.equal(
    parseShadowArgs([
      '--account',
      '11111111-1111-4111-8111-111111111111',
      '--review',
      'review.json',
    ]).review,
    'review.json',
  )
})

test('source namespaces prevent assignment identifiers from masking membership, connector or seat review', () => {
  const p = createAuthorityReviewPacket(
    compareAuthority(
      {
        account,
        bodyScopes: [],
        assignments: [
          'membership:eligibility',
          'connector:eligibility',
          'ngo_seats:seat',
        ].map((id) => ({ ...row, id })),
        connectorSource: {
          demoAccount: false,
          individual: true,
          emailVerified: true,
          operatorAllowlisted: false,
          claims: [],
        },
        organizationSeats: [
          {
            id: 'seat',
            org_account_id: 'synthetic-org',
            seat_role: 'viewer',
            status: 'active',
            accepted_at: '2026-01-01',
            source_fingerprint: 'b'.repeat(64),
          },
        ],
      },
      now,
    ),
  )
  assert.equal(new Set(p.items.map((item) => item.id)).size, p.items.length)
  for (const subject of [
    'membership:eligibility',
    'connector:eligibility',
    'ngo_seats:seat',
  ]) {
    const matching = p.items.filter((item) => item.subject === subject)
    assert.equal(matching.length, 2)
    assert.equal(new Set(matching.map((item) => item.source)).size, 2)
    const record = review(p)
    record.decisions = record.decisions.filter(
      (entry) => entry.itemId !== matching[0].id,
    )
    assert.ok(
      checkAuthorityReview(record, p).issues.includes(
        `missing_review_item:${matching[0].id}`,
      ),
    )
  }
  assert.equal(checkAuthorityReview(review(p), p).status, 'recorded')
})

test('duplicate assignment sources fail closed instead of sharing a decision', () => {
  assert.throws(
    () =>
      createAuthorityReviewPacket(
        compareAuthority(
          {
            account,
            bodyScopes: [],
            assignments: [row, { ...row, role: 'lead' }],
          },
          now,
        ),
      ),
    /Duplicate source item/,
  )
})

test('coverage gaps require their own unresolved acknowledgement and cannot be accepted as grants', () => {
  const p = packet()
  const gaps = p.items.filter((item) => item.kind === 'coverage')
  assert.deepEqual(gaps.map((item) => item.subject).sort(), [
    'connector_source_not_loaded',
    'organization_seats_not_loaded',
  ])
  const record = review(p)
  const result = checkAuthorityReview(record, p)
  assert.equal(result.status, 'recorded')
  assert.deepEqual(
    result.unresolvedCoverage.sort(),
    gaps.map((item) => item.subject).sort(),
  )
  assert.ok(result.unresolvedEvidence.length)
  assert.equal(result.cutoverSupported, false)
  for (const gap of gaps) {
    const accepted = {
      ...record,
      decisions: record.decisions.map((entry) =>
        entry.itemId === gap.id
          ? { ...entry, decision: 'accept_proposed' }
          : entry,
      ),
    }
    assert.ok(
      checkAuthorityReview(accepted, p).issues.includes(
        `decision_required:${gap.id}`,
      ),
    )
    const omitted = {
      ...record,
      decisions: record.decisions.filter((entry) => entry.itemId !== gap.id),
    }
    assert.ok(
      checkAuthorityReview(omitted, p).issues.includes(
        `missing_review_item:${gap.id}`,
      ),
    )
  }
})

test('v1 review records cannot be reused against source-namespaced v2 packets', () => {
  const p = packet()
  const old = { ...review(p), schemaVersion: 'authority-review-v1' }
  assert.equal(p.schemaVersion, 'authority-review-v2')
  assert.ok(
    checkAuthorityReview(old, p).issues.includes('unsupported_review_schema'),
  )
  assert.notEqual(checkAuthorityReview(old, p).status, 'recorded')
})

test('duplicate account, review and output selectors cannot silently replace the intended review target', () => {
  const id = '11111111-1111-4111-8111-111111111111'
  for (const args of [
    ['--account', id, '--account', '22222222-2222-4222-8222-222222222222'],
    ['--all', '--all'],
    ['--account', id, '--review', 'first.json', '--review', 'second.json'],
    ['--all', '--output', 'first.json', '--output', 'second.json'],
  ])
    assert.throws(() => parseShadowArgs(args), /Duplicate/)
})

test('duplicate seat sources fail closed while equal IDs in distinct source tables remain reviewable', () => {
  const seat = {
    id: row.id,
    org_account_id: 'synthetic-org',
    seat_role: 'viewer',
    status: 'active',
    accepted_at: '2026-01-01',
    source_fingerprint: 'b'.repeat(64),
  }
  const source = {
    account,
    bodyScopes: [],
    assignments: [row],
    organizationSeats: [seat],
  }
  const p = createAuthorityReviewPacket(compareAuthority(source, now))
  assert.ok(
    p.items.some(
      (item) =>
        item.source === 'account_assignments' && item.subject === row.id,
    ),
  )
  assert.ok(
    p.items.some(
      (item) =>
        item.source === 'ngo_seats' && item.subject === `ngo_seats:${row.id}`,
    ),
  )
  assert.throws(
    () =>
      createAuthorityReviewPacket(
        compareAuthority(
          {
            ...source,
            organizationSeats: [seat, { ...seat, seat_role: 'owner' }],
          },
          now,
        ),
      ),
    /Duplicate source item/,
  )
})

test('unresolved evidence reports exact known item IDs once without incorporating unknown decisions', () => {
  const p = packet()
  const record = review(p)
  const expected = record.decisions
    .filter((entry) => entry.decision === 'needs_evidence')
    .map((entry) => entry.itemId)
    .sort()
  const item = record.decisions.find(
    (entry) => entry.decision === 'needs_evidence',
  )
  const result = checkAuthorityReview(
    {
      ...record,
      decisions: [...record.decisions, item, { ...item, itemId: 'unknown' }],
    },
    p,
  )
  assert.equal(result.status, 'incomplete')
  assert.deepEqual(result.unresolvedEvidence, expected)
  assert.equal(result.authorizationVerified, false)
})

test('assignment packets expose scoped validity and provenance facts while excluding injected private source fields', () => {
  const source = compareAuthority(
    {
      account,
      bodyScopes: [],
      assignments: [
        { ...row, ends_at: null, assigned_by: null, evidence_present: false },
      ],
    },
    now,
  )
  Object.assign(source.grants[0], {
    email: 'private@example.invalid',
    phone: 'private-phone',
    evidence: 'private-evidence-text',
    assigned_by: 'private-actor',
    token: 'private-token',
  })
  const p = createAuthorityReviewPacket(source)
  const item = p.items.find((item) => item.source === 'account_assignments')
  const context = JSON.parse(item.context)
  assert.equal(context.scopeType, 'working_group')
  assert.equal(context.scopeId, 'finance')
  assert.equal(context.sourceRole, 'contact')
  assert.equal(context.mappedRole, 'wg_contact')
  assert.equal(context.startsAt, '2026-01-01T00:00:00.000Z')
  assert.equal(context.endsAt, null)
  assert.equal(context.status, 'active')
  assert.equal(context.evidencePresent, false)
  assert.equal(context.appointingActorPresent, false)
  const json = JSON.stringify(p)
  for (const secret of [
    'private@example.invalid',
    'private-phone',
    'private-evidence-text',
    'private-actor',
    'private-token',
  ])
    assert.equal(json.includes(secret), false)
  assert.match(p.verificationCaveat, /independent verification/)
  assert.equal(p.authoritative, false)
})

test('review facts bind into the packet even when exclusion reasons and capability differences are unchanged', () => {
  const source = compareAuthority(
    {
      account: { ...account, membership_status: 'registered' },
      bodyScopes: [],
      assignments: [row],
    },
    now,
  )
  const p = createAuthorityReviewPacket(source)
  for (const change of [
    { scopeId: 'energy' },
    { startsAt: '2026-02-01T00:00:00.000Z' },
    { sourceRole: 'lead' },
    { evidencePresent: false },
  ]) {
    const changed = structuredClone(source)
    Object.assign(changed.grants[0], change)
    const fresh = createAuthorityReviewPacket(changed)
    assert.deepEqual(fresh.current, p.current)
    assert.deepEqual(fresh.proposed, p.proposed)
    assert.notEqual(fresh.packetId, p.packetId)
    assert.equal(checkAuthorityReview(review(p), fresh).status, 'stale')
  }
})

test('published decision choices cannot turn a coverage acknowledgement into grant acceptance', () => {
  const p = packet()
  const gap = p.items.find((item) => item.kind === 'coverage')
  assert.deepEqual(gap.allowedDecisions, ['acknowledged_unresolved'])
  const grant = p.items.find((item) => item.source === 'account_assignments')
  assert.deepEqual(grant.allowedDecisions, [
    'retain_current',
    'accept_proposed',
    'needs_evidence',
  ])
  // A reader changing presentation metadata cannot change parser policy.
  gap.allowedDecisions = ['accept_proposed']
  const record = review(p)
  record.decisions.find((entry) => entry.itemId === gap.id).decision =
    'accept_proposed'
  assert.ok(
    checkAuthorityReview(record, p).issues.includes(
      `decision_required:${gap.id}`,
    ),
  )
  assert.equal(checkAuthorityReview(record, p).cutoverSupported, false)
})
