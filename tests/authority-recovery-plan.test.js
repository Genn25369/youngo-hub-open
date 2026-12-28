import test from 'node:test'
import assert from 'node:assert/strict'
import {
  planTechnicalRecovery,
  assessRecoveryPlanFreshness,
} from '../server/modules/authority/recoveryPlan.ts'
import { hasCapability } from '../server/lib/access.js'

const now = new Date('2026-10-06T12:00:00Z')
const context = {
  targetAccountId: 'locked-operator',
  instanceId: 'synthetic-instance',
  accountActive: true,
  authorizedOperatorIds: ['recovery-operator'],
  authenticatedOperatorId: 'recovery-operator',
  grant: {
    id: 'technical-grant',
    version: 'source-version-one',
    state: 'locked',
    expiresAt: '2026-10-06T13:00:00Z',
    capabilities: ['technical.access.repair', 'technical.audit.inspect'],
  },
}
const request = {
  action: 'restore_technical_access',
  incidentReference: 'synthetic-lockout-incident',
  operatorId: 'recovery-operator',
  targetAccountId: context.targetAccountId,
  expectedVersion: context.grant.version,
}

test('alternate UUID casing cannot bypass pure recovery self-service denial', () => {
  const id = 'abcdef01-2345-6789-abcd-abcdef012345'
  assert.throws(
    () =>
      planTechnicalRecovery(
        { ...request, operatorId: id, targetAccountId: id.toUpperCase() },
        {
          ...context,
          targetAccountId: id.toUpperCase(),
          authenticatedOperatorId: id,
          authorizedOperatorIds: [id],
        },
        now,
      ),
    /Self-recovery/,
  )
})

test('lockout contract restores only existing technical scope for at most fifteen minutes', () => {
  const source = structuredClone(context)
  const plan = planTechnicalRecovery(request, source, now)
  assert.equal(plan.expiresAt, '2026-10-06T12:15:00.000Z')
  assert.equal(plan.patch.state, 'active')
  assert.equal(plan.patch.expiresAt, plan.expiresAt)
  assert.equal(plan.applicationSupported, false)
  assert.equal(plan.requiresIndependentReview, true)
  assert.equal(hasCapability(plan, 'accounts.manage'), false)
  assert.equal(plan.patch.role, undefined)
  assert.deepEqual(source, context)
  assert.equal(
    assessRecoveryPlanFreshness(plan, context, new Date('2026-10-06T12:14:59Z'))
      .status,
    'fresh',
  )
})
test('recovery cannot invent grants, restore revoked grants or override membership ending', () => {
  for (const change of [
    { grant: null },
    { grant: { ...context.grant, state: 'revoked' } },
    { grant: { ...context.grant, state: 'active' } },
    { accountActive: false },
    { grant: { ...context.grant, expiresAt: now.toISOString() } },
  ])
    assert.throws(() =>
      planTechnicalRecovery(request, { ...context, ...change }, now),
    )
})
test('recovery rejects broad privileges, self-service, spoofed operators and extra mutation fields', () => {
  for (const capability of [
    'content.publish',
    'membership.review',
    'intelligence.contacts.read',
    'negotiations.candidates.apply:track:x',
    'accounts.manage',
  ])
    assert.throws(
      () =>
        planTechnicalRecovery(
          request,
          {
            ...context,
            grant: { ...context.grant, capabilities: [capability] },
          },
          now,
        ),
      /unsupported privileges/,
    )
  assert.throws(
    () =>
      planTechnicalRecovery(
        { ...request, operatorId: 'unlisted' },
        context,
        now,
      ),
    /not authorized/,
  )
  assert.throws(
    () =>
      planTechnicalRecovery(
        { ...request, operatorId: context.targetAccountId },
        {
          ...context,
          authorizedOperatorIds: [context.targetAccountId],
          authenticatedOperatorId: context.targetAccountId,
        },
        now,
      ),
    /Self-recovery/,
  )
  assert.throws(
    () => planTechnicalRecovery({ ...request, role: 'admin' }, context, now),
    /Unsupported recovery field/,
  )
  assert.throws(
    () =>
      planTechnicalRecovery(
        { ...request, incidentReference: '' },
        context,
        now,
      ),
    /references are required/,
  )
})
test('source changes, revocation, expiry and modified reviewed patches invalidate recovery plans', () => {
  const plan = planTechnicalRecovery(request, context, now)
  for (const changes of [
    { grant: { ...context.grant, version: 'new-version' } },
    { authorizedOperatorIds: [] },
    { accountActive: false },
    { instanceId: 'another-instance' },
    { grant: { ...context.grant, state: 'revoked' } },
  ])
    assert.equal(
      assessRecoveryPlanFreshness(plan, { ...context, ...changes }, now).status,
      'stale_or_modified',
    )
  for (const changes of [
    { patch: { ...plan.patch, capabilities: ['content.publish'] } },
    { sourceGrantId: 'another-grant' },
    { instanceId: 'another-instance' },
    { applicationSupported: true },
    { expiresAt: '2027-01-01' },
  ])
    assert.equal(
      assessRecoveryPlanFreshness({ ...plan, ...changes }, context, now).status,
      'stale_or_modified',
    )
  assert.equal(
    assessRecoveryPlanFreshness(plan, context, new Date(plan.expiresAt)).status,
    'expired_or_invalid_clock',
  )
})
test('recovery cannot extend original source expiry and rejects stale target versions', () => {
  const plan = planTechnicalRecovery(
    request,
    {
      ...context,
      grant: { ...context.grant, expiresAt: '2026-10-06T12:03:00Z' },
    },
    now,
  )
  assert.equal(plan.expiresAt, '2026-10-06T12:03:00.000Z')
  assert.throws(
    () =>
      planTechnicalRecovery(
        { ...request, expectedVersion: 'old-version' },
        context,
        now,
      ),
    /Stale recovery target/,
  )
})
