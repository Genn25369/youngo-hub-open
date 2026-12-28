import test from 'node:test'
import assert from 'node:assert/strict'
import { compareConnector } from '../server/modules/authority/connectorShadow.ts'
import { decideEligibility } from '../server/lib/agentKeys.js'
import { toolsFor } from '../server/lib/agentGateway.js'
import { compareAuthority } from '../server/modules/authority/shadow.ts'
import {
  createAuthorityReviewPacket,
  checkAuthorityReview,
} from '../server/modules/authority/review.ts'

const account = {
  id: 'synthetic',
  role: 'wg_contact',
  membership_track: 'constituency_work',
  constituency_work_status: 'active',
  membership_status: 'active',
  hub_access_status: 'active',
}
const source = {
  demoAccount: false,
  individual: true,
  emailVerified: true,
  operatorAllowlisted: false,
  claims: [{ kind: 'wg_contact', wgSlug: 'finance' }],
}
const assignment = {
  id: 'assignment',
  scope_type: 'working_group',
  scope_id: 'finance',
  role: 'contact',
  status: 'active',
  starts_at: '2026-01-01',
  ends_at: '2027-01-01',
  assigned_by: 'appointer',
  evidence_present: true,
  source_fingerprint: 'a'.repeat(64),
}
const report = (facts = source, rows = [assignment]) =>
  compareAuthority(
    {
      account,
      connectorSource: facts,
      assignments: rows,
      organizationSeats: [],
      bodyScopes: [],
    },
    new Date('2026-10-06'),
  )

test('connector diagnostic eligibility and tool names match existing runtime policy', () => {
  for (const role of ['admin', 'focal_point', 'wg_contact', 'member'])
    for (const status of ['active', 'rejected', 'expired', 'terminated'])
      for (const overrides of [
        {},
        { demoAccount: true },
        { individual: false },
        { emailVerified: false },
        { operatorAllowlisted: true },
        { claims: [] },
      ]) {
        const facts = { ...source, ...overrides }
        const current = { ...account, role, membership_status: status }
        const blocked = ['rejected', 'expired', 'terminated'].includes(status)
          ? status
          : null
        const plan = {
          matched: facts.claims.length > 0,
          emailVerified: facts.emailVerified,
          blocked: facts.claims.length ? blocked : null,
          claims: facts.claims.map((claim) => ({
            ...claim,
            status: blocked
              ? 'blocked'
              : facts.emailVerified
                ? 'active'
                : 'pending_email',
          })),
        }
        const runtime = decideEligibility(
          {
            ...current,
            email: facts.demoAccount
              ? 'synthetic@youngo.demo'
              : 'synthetic@example.invalid',
            entity_type: facts.individual ? 'individual' : 'organization',
          },
          {
            plan,
            operatorIds: new Set(facts.operatorAllowlisted ? [account.id] : []),
          },
        )
        const shadow = compareConnector(current, facts, [assignment])
        assert.equal(shadow.gate, runtime.gate)
        assert.equal(shadow.connectorRole, runtime.connectorRole)
        assert.deepEqual(shadow.tools, toolsFor(runtime).sort())
      }
})
test('roster tool advertisement does not grant a WG action without a current assignment', () => {
  assert.ok(report(source, []).connector.tools.includes('add_wg_activity'))
  assert.deepEqual(report(source, []).connector.groups, [])
  assert.deepEqual(report().connector.groups, ['finance'])
  for (const changes of [
    { status: 'inactive' },
    { ends_at: '2026-10-06' },
    { starts_at: '2026-10-07' },
    { role: 'member' },
    { scope_id: 'ace' },
  ]) {
    assert.deepEqual(
      report(source, [{ ...assignment, ...changes }]).connector.groups,
      [],
    )
  }
  assert.equal(report().connector.keyValidityInspected, false)
  assert.equal(report().authoritative, false)
})
test('connector roster and verification changes stale the review without exposing personal fields', () => {
  const packet = createAuthorityReviewPacket(report())
  assert.ok(
    packet.items.some((item) => item.subject === 'connector:eligibility'),
  )
  for (const changes of [
    { claims: [] },
    { emailVerified: false },
    { operatorAllowlisted: true },
  ]) {
    assert.equal(
      checkAuthorityReview(
        packet.reviewTemplate,
        createAuthorityReviewPacket(report({ ...source, ...changes })),
      ).status,
      'stale',
    )
  }
  const serialized = JSON.stringify(
    report({
      ...source,
      email: 'private@example.invalid',
      token_hash: 'private-hash',
      claims: [{ ...source.claims[0], name: 'Private Name' }],
    }),
  )
  for (const secret of [
    'private@example.invalid',
    'private-hash',
    'Private Name',
    'token_hash',
  ])
    assert.equal(serialized.includes(secret), false)
})
test('negotiation reference inventory distinguishes existence from permission approval', () => {
  for (const scope_type of ['negotiation_track', 'negotiation_project']) {
    const exists = report(source, [
      {
        ...assignment,
        scope_type,
        scope_id: 'synthetic-target',
        role: 'reviewer',
        scope_reference: 'exists',
      },
    ])
    assert.equal(
      exists.grants[0].disposition,
      'scope_exists_mapping_requires_review',
    )
    assert.equal(exists.grants[0].scopeReference, 'exists')
    assert.equal(
      exists.proposed.some((cap) => cap.startsWith('negotiations.')),
      false,
    )
    const packet = createAuthorityReviewPacket(exists)
    for (const scope_reference of ['missing', 'source_unavailable']) {
      const changed = report(source, [
        {
          ...assignment,
          scope_type,
          scope_id: 'synthetic-target',
          role: 'reviewer',
          scope_reference,
        },
      ])
      assert.equal(changed.grants[0].disposition, 'invalid_or_unverified_scope')
      assert.equal(
        checkAuthorityReview(
          packet.reviewTemplate,
          createAuthorityReviewPacket(changed),
        ).status,
        'stale',
      )
    }
  }
})
