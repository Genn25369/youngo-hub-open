import { createHash } from 'node:crypto'

export const RECOVERY_CONTRACT = 'technical-recovery-plan-v1'
const allowedCapabilities = new Set([
  'technical.access.repair',
  'technical.audit.inspect',
])
export interface TechnicalRecoveryContext {
  targetAccountId: string
  instanceId: string
  accountActive: boolean
  authorizedOperatorIds: readonly string[]
  authenticatedOperatorId: string
  grant: {
    id: string
    version: string
    state: 'active' | 'locked' | 'revoked'
    expiresAt: string
    capabilities: readonly string[]
  } | null
}
function text(value: unknown, max = 300): value is string {
  return (
    typeof value === 'string' && value.trim().length > 0 && value.length <= max
  )
}

function sameAccount(left: string, right: string) {
  const isUuid = (value: string) =>
    /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
  return (
    left === right ||
    (isUuid(left) &&
      isUuid(right) &&
      left.toLowerCase() === right.toLowerCase())
  )
}

// PostgreSQL jsonb does not preserve object key order. Integrity compares
// structure while still rejecting added, removed or changed fields.
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value !== null && typeof value === 'object')
    return `{${Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(',')}}`
  return JSON.stringify(value)
}

// Pure planning contract. The separate operations.ts service owns offline
// authentication, persistence, review and application. Context must come from
// that trusted source adapter, never from browser/body role claims.
export function planTechnicalRecovery(
  input: unknown,
  context: TechnicalRecoveryContext,
  now = new Date(),
) {
  if (!Number.isFinite(now.getTime()))
    throw new Error('Invalid recovery clock.')
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('Recovery request must be an object.')
  const request = input as Record<string, unknown>
  const fields = [
    'action',
    'incidentReference',
    'operatorId',
    'targetAccountId',
    'expectedVersion',
  ]
  if (Object.keys(request).some((key) => !fields.includes(key)))
    throw new Error('Unsupported recovery field.')
  if (request.action !== 'restore_technical_access')
    throw new Error('Unsupported recovery action.')
  if (
    !text(request.incidentReference) ||
    !text(request.operatorId) ||
    !text(request.targetAccountId) ||
    !text(request.expectedVersion)
  )
    throw new Error('Recovery references are required.')
  if (
    request.operatorId !== context.authenticatedOperatorId ||
    !context.authorizedOperatorIds.includes(request.operatorId)
  )
    throw new Error('Operator is not authorized for recovery.')
  if (sameAccount(request.operatorId, context.targetAccountId))
    throw new Error('Self-recovery is prohibited.')
  if (
    request.targetAccountId !== context.targetAccountId ||
    request.expectedVersion !== context.grant?.version
  )
    throw new Error('Stale recovery target.')
  if (!context.accountActive)
    throw new Error(
      'Recovery cannot override account suspension or membership ending.',
    )
  const grant = context.grant
  if (!grant || grant.state !== 'locked')
    throw new Error('Only an existing locked technical grant can be restored.')
  if (!text(context.instanceId) || !text(grant.id) || !text(grant.version))
    throw new Error('Recovery source scope is required.')
  const sourceExpiry = new Date(grant.expiresAt).getTime()
  if (!Number.isFinite(sourceExpiry) || sourceExpiry <= now.getTime())
    throw new Error('Recovery cannot renew an expired grant.')
  if (
    !grant.capabilities.length ||
    grant.capabilities.some((cap) => !allowedCapabilities.has(cap))
  )
    throw new Error('Recovery source contains unsupported privileges.')
  const recoveryExpiry = new Date(
    Math.min(now.getTime() + 15 * 60 * 1000, sourceExpiry),
  ).toISOString()
  const payload = {
    contractVersion: RECOVERY_CONTRACT,
    incidentReference: request.incidentReference,
    operatorId: request.operatorId,
    targetAccountId: context.targetAccountId,
    instanceId: context.instanceId,
    sourceGrantId: grant.id,
    expectedVersion: grant.version,
    createdAt: now.toISOString(),
    expiresAt: recoveryExpiry,
    patch: {
      state: 'active' as const,
      expiresAt: recoveryExpiry,
      capabilities: [...new Set(grant.capabilities)].sort(),
    },
  }
  return {
    ...payload,
    planId: createHash('sha256').update(JSON.stringify(payload)).digest('hex'),
    mode: 'contract_rehearsal' as const,
    authoritative: false as const,
    applicationSupported: false as const,
    requiresIndependentReview: true as const,
    requiredAuditTransitions: [
      'recovery.proposed',
      'recovery.reviewed',
      'recovery.applied',
      'recovery.expired_or_rejected',
    ],
  }
}

export function assessRecoveryPlanFreshness(
  plan: ReturnType<typeof planTechnicalRecovery>,
  context: TechnicalRecoveryContext,
  now = new Date(),
) {
  // Reconstruct only for integrity validation; an applier must apply the
  // stored exact patch and never regenerate candidate content at application.
  let status = 'fresh'
  if (
    !Number.isFinite(now.getTime()) ||
    now.getTime() < new Date(plan.createdAt).getTime() ||
    now.getTime() >= new Date(plan.expiresAt).getTime()
  )
    status = 'expired_or_invalid_clock'
  else {
    try {
      const check = planTechnicalRecovery(
        {
          action: 'restore_technical_access',
          incidentReference: plan.incidentReference,
          operatorId: plan.operatorId,
          targetAccountId: plan.targetAccountId,
          expectedVersion: plan.expectedVersion,
        },
        context,
        new Date(plan.createdAt),
      )
      if (
        Object.keys(plan).length !== Object.keys(check).length ||
        (Object.keys(check) as (keyof typeof check)[]).some(
          (key) => stableJson(check[key]) !== stableJson(plan[key]),
        )
      )
        status = 'stale_or_modified'
    } catch {
      status = 'stale_or_modified'
    }
  }
  return {
    status,
    authoritative: false as const,
    applicationSupported: false as const,
  }
}
