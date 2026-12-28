import { createHash } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import {
  getAuthorityOperationProfile,
  getAuthorityShadowReport,
  getTechnicalAccessProfile,
} from '../../lib/access.js'
import { recordAudit } from '../../lib/audit.js'
import {
  requireEligibleAuthorityAccount,
  type AuthorityActor,
} from './operationAuthority.ts'
import { createAuthorityReviewPacket, checkAuthorityReview } from './review.ts'
import {
  planTechnicalRecovery,
  assessRecoveryPlanFreshness,
  type TechnicalRecoveryContext,
} from './recoveryPlan.ts'

export function canonicalAuthorityJson(value: unknown): string {
  if (Array.isArray(value))
    return `[${value.map(canonicalAuthorityJson).join(',')}]`
  if (value !== null && typeof value === 'object')
    return `{${Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(
        ([key, item]) =>
          `${JSON.stringify(key)}:${canonicalAuthorityJson(item)}`,
      )
      .join(',')}}`
  return JSON.stringify(value)
}
const digest = (value: unknown) =>
  createHash('sha256').update(canonicalAuthorityJson(value)).digest('hex')
const uuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
const bounded = (value: unknown, max = 100): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max
const capabilities = {
  record_authority_review: 'authority.review',
  assess_authority_review: 'authority.review',
  open_recovery_incident: 'recovery.propose',
  close_recovery_incident: 'recovery.propose',
  propose_recovery: 'recovery.propose',
  review_recovery: 'recovery.review',
  apply_recovery: 'recovery.apply',
  inspect_recovery: 'recovery.inspect',
} as const
type Action = keyof typeof capabilities
type Input = Record<string, unknown> & {
  action: Action
  targetAccountId: string
  idempotencyKey: string
}
type Plan = ReturnType<typeof planTechnicalRecovery>
type StoredPlan = {
  id: string
  payload: Plan
  state: string
  instance_id: string
  target_account_id: string
  source_grant_id: string
  incident_id: string
  incident_version: string
  operator_credential_id: string
  operator_binding: AuthorityActor['binding']
  reviewer_credential_id: string | null
  reviewer_binding: AuthorityActor['binding'] | null
}
function validateInput(value: unknown): Input {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Operation must be an object.')
  const input = value as Record<string, unknown>
  if (
    typeof input.action !== 'string' ||
    !Object.hasOwn(capabilities, input.action)
  )
    throw new Error('Unsupported authority operation.')
  const fields: Record<Action, string[]> = {
    record_authority_review: ['review'],
    assess_authority_review: ['reviewId'],
    open_recovery_incident: ['incidentReference'],
    close_recovery_incident: ['incidentId', 'expectedVersion'],
    propose_recovery: ['grantId', 'expectedVersion', 'incidentId'],
    review_recovery: ['planId', 'decision'],
    apply_recovery: ['planId'],
    inspect_recovery: ['planId'],
  }
  const action = input.action as Action
  if (
    Object.keys(input).some(
      (key) =>
        ![
          'action',
          'targetAccountId',
          'idempotencyKey',
          ...fields[action],
        ].includes(key),
    )
  )
    throw new Error('Unsupported authority operation field.')
  if (!uuid(input.targetAccountId) || !bounded(input.idempotencyKey))
    throw new Error('Explicit target and idempotency key are required.')
  if (action === 'assess_authority_review' && !uuid(input.reviewId))
    throw new Error('Exact authority review ID is required.')
  if (
    action === 'open_recovery_incident' &&
    !bounded(input.incidentReference, 300)
  )
    throw new Error('Incident reference is required.')
  if (
    action === 'close_recovery_incident' &&
    (!uuid(input.incidentId) || !uuid(input.expectedVersion))
  )
    throw new Error('Exact incident ID/version are required.')
  if (
    action === 'propose_recovery' &&
    !['grantId', 'expectedVersion', 'incidentId'].every((key) =>
      uuid(input[key]),
    )
  )
    throw new Error('Recovery source/incident versions are required.')
  if (
    ['review_recovery', 'apply_recovery', 'inspect_recovery'].includes(
      action,
    ) &&
    (typeof input.planId !== 'string' || !/^[a-f0-9]{64}$/.test(input.planId))
  )
    throw new Error('Exact recovery plan ID is required.')
  if (
    action === 'review_recovery' &&
    (typeof input.decision !== 'string' ||
      !['approve', 'reject'].includes(input.decision))
  )
    throw new Error('Explicit recovery review decision is required.')
  // PostgreSQL UUID identity is case-insensitive. Normalize before comparing
  // human identities so alternate spelling cannot bypass independence checks.
  return {
    ...input,
    targetAccountId: input.targetAccountId.toLowerCase(),
    ...Object.fromEntries(
      ['grantId', 'expectedVersion', 'incidentId', 'reviewId']
        .filter((key) => uuid(input[key]))
        .map((key) => [key, (input[key] as string).toLowerCase()]),
    ),
  } as Input
}
async function clock(client: PoolClient): Promise<Date> {
  const {
    rows: [row],
  } = await client.query('SELECT clock_timestamp() AS now')
  return row.now
}
async function audit(
  client: PoolClient,
  actor: AuthorityActor,
  action: string,
  targetId: string,
  facts: Record<string, unknown>,
) {
  await recordAudit({
    client,
    actorId: actor.accountId,
    action,
    targetType: 'authority_operations',
    targetId,
    after: { ...facts, authorityBinding: actor.binding },
  })
}
function requireIndependent(
  actor: AuthorityActor,
  target: string,
  proposer?: string,
) {
  if (actor.accountId === target || actor.accountId === proposer)
    throw new Error('An independent human reviewer is required.')
}
async function recoverySource(
  client: PoolClient,
  instance: string,
  target: string,
  grantId: unknown,
  incidentId: unknown,
  operator: AuthorityActor,
) {
  await requireEligibleAuthorityAccount(client, target)
  const {
    rows: [incident],
  } = await client.query(
    `SELECT id,version FROM authority_incidents WHERE id=$1 AND instance_id=$2 AND target_account_id=$3 AND opened_by=$4 AND state='open' FOR SHARE`,
    [incidentId, instance, target, operator.credentialId],
  )
  if (!incident)
    throw new Error(
      'Recovery incident is not open for this operator and target.',
    )
  const {
    rows: [grant],
  } = await client.query(
    `SELECT id,version,state,expires_at,capabilities FROM authority_technical_grants WHERE id=$1 AND instance_id=$2 AND target_account_id=$3 FOR UPDATE`,
    [grantId, instance, target],
  )
  const context: TechnicalRecoveryContext = {
    targetAccountId: target,
    instanceId: instance,
    accountActive: true,
    authenticatedOperatorId: operator.accountId,
    authorizedOperatorIds: [operator.accountId],
    grant: grant
      ? {
          id: grant.id,
          version: grant.version,
          state: grant.state,
          expiresAt: grant.expires_at.toISOString(),
          capabilities: grant.capabilities,
        }
      : null,
  }
  return { incident, context }
}
async function loadPlan(client: PoolClient, input: Input, instance: string) {
  const {
    rows: [plan],
  } = await client.query<StoredPlan>(
    'SELECT * FROM authority_recovery_plans WHERE id=$1 AND instance_id=$2 AND target_account_id=$3 FOR UPDATE',
    [input.planId, instance, input.targetAccountId],
  )
  if (!plan) throw new Error('Recovery plan is not available in this scope.')
  return plan
}
async function recheckOperator(client: PoolClient, plan: StoredPlan) {
  const actor = await getAuthorityOperationProfile(
    client,
    { credentialId: plan.operator_credential_id },
    plan.instance_id,
    plan.target_account_id,
    'recovery.propose',
  )
  if (
    canonicalAuthorityJson(actor.binding) !==
    canonicalAuthorityJson(plan.operator_binding)
  )
    throw new Error('Recovery operator authority is no longer fresh.')
  return actor
}
async function execute(
  client: PoolClient,
  actor: AuthorityActor,
  input: Input,
  instance: string,
): Promise<Record<string, unknown>> {
  if (input.action === 'open_recovery_incident') {
    const {
      rows: [incident],
    } = await client.query(
      `INSERT INTO authority_incidents(instance_id,target_account_id,opened_by,incident_reference) VALUES($1,$2,$3,$4) RETURNING id,version`,
      [
        instance,
        input.targetAccountId,
        actor.credentialId,
        input.incidentReference,
      ],
    )
    await audit(client, actor, 'recovery.incident.opened', incident.id, {
      instanceId: instance,
      targetAccountId: input.targetAccountId,
      incidentVersion: incident.version,
    })
    return {
      status: 'open',
      incidentId: incident.id,
      incidentVersion: incident.version,
    }
  }
  if (input.action === 'close_recovery_incident') {
    const {
      rows: [incident],
    } = await client.query(
      `UPDATE authority_incidents SET state='closed' WHERE id=$1 AND instance_id=$2 AND target_account_id=$3 AND opened_by=$4 AND version=$5 AND state='open' RETURNING version`,
      [
        input.incidentId,
        instance,
        input.targetAccountId,
        actor.credentialId,
        input.expectedVersion,
      ],
    )
    if (!incident) throw new Error('Incident scope/version is not fresh.')
    await audit(
      client,
      actor,
      'recovery.incident.closed',
      String(input.incidentId),
      {
        instanceId: instance,
        targetAccountId: input.targetAccountId,
        incidentVersion: incident.version,
      },
    )
    return {
      status: 'closed',
      incidentId: input.incidentId,
      incidentVersion: incident.version,
    }
  }
  if (input.action === 'assess_authority_review') {
    const {
      rows: [saved],
    } = await client.query(
      'SELECT packet_id,reviewer_credential_id,authority_binding,review_record FROM authority_verified_reviews WHERE id=$1 AND instance_id=$2 AND target_account_id=$3 FOR SHARE',
      [input.reviewId, instance, input.targetAccountId],
    )
    if (!saved)
      throw new Error('Authority review is unavailable in this scope.')
    const report = await getAuthorityShadowReport(
      client,
      input.targetAccountId,
      await clock(client),
    )
    if (!report) throw new Error('Authority target is unavailable.')
    const assessment = checkAuthorityReview(
      saved.review_record,
      createAuthorityReviewPacket(report),
    )
    let authorizationVerified = false
    try {
      const reviewer = await getAuthorityOperationProfile(
        client,
        { credentialId: saved.reviewer_credential_id },
        instance,
        input.targetAccountId,
        'authority.review',
      )
      requireIndependent(reviewer, input.targetAccountId)
      authorizationVerified =
        canonicalAuthorityJson(reviewer.binding) ===
        canonicalAuthorityJson(saved.authority_binding)
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !/not active|not eligible|not authorized|independent/.test(
          error.message,
        )
      )
        throw error
    }
    await audit(
      client,
      actor,
      'authority.review.assessed',
      String(input.reviewId),
      {
        instanceId: instance,
        packetId: saved.packet_id,
        status: assessment.status,
        authorizationVerified,
      },
    )
    return {
      ...assessment,
      authorizationVerified,
      reviewId: input.reviewId,
      cutoverSupported: false,
    }
  }
  if (input.action === 'record_authority_review') {
    requireIndependent(actor, input.targetAccountId)
    const report = await getAuthorityShadowReport(
      client,
      input.targetAccountId,
      await clock(client),
    )
    if (!report) throw new Error('Authority target is unavailable.')
    const packet = createAuthorityReviewPacket(report)
    const assessment = checkAuthorityReview(input.review, packet)
    if (assessment.status !== 'recorded')
      throw new Error('Authority review must be complete and fresh.')
    const review = input.review as {
      schemaVersion: string
      packetId: string
      reviewerReference: string
      decisions: {
        itemId: string
        decision: string
        rationale: string
        evidenceReferences: string[]
      }[]
    }
    if (review.reviewerReference !== actor.accountId)
      throw new Error(
        'Review reviewer reference must match the authenticated human.',
      )
    // Store only the validated record projection, never arbitrary input fields.
    const record = {
      schemaVersion: review.schemaVersion,
      packetId: packet.packetId,
      reviewerReference: actor.accountId,
      decisions: review.decisions.map(
        ({ itemId, decision, rationale, evidenceReferences }) => ({
          itemId,
          decision,
          rationale,
          evidenceReferences,
        }),
      ),
    }
    const {
      rows: [saved],
    } = await client.query(
      `INSERT INTO authority_verified_reviews(instance_id,target_account_id,packet_id,reviewer_credential_id,authority_binding,review_record) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
      [
        instance,
        input.targetAccountId,
        packet.packetId,
        actor.credentialId,
        actor.binding,
        record,
      ],
    )
    await audit(client, actor, 'authority.review.recorded', saved.id, {
      instanceId: instance,
      targetAccountId: input.targetAccountId,
      packetId: packet.packetId,
    })
    return {
      ...assessment,
      authorizationVerified: true,
      reviewId: saved.id,
      reviewerAccountId: actor.accountId,
      packetId: packet.packetId,
      cutoverSupported: false,
    }
  }
  if (input.action === 'propose_recovery') {
    const { incident, context } = await recoverySource(
      client,
      instance,
      input.targetAccountId,
      input.grantId,
      input.incidentId,
      actor,
    )
    const plan = planTechnicalRecovery(
      {
        action: 'restore_technical_access',
        incidentReference: incident.id,
        operatorId: actor.accountId,
        targetAccountId: input.targetAccountId,
        expectedVersion: input.expectedVersion,
      },
      context,
      await clock(client),
    )
    await client.query(
      `INSERT INTO authority_recovery_plans(id,instance_id,target_account_id,source_grant_id,incident_id,incident_version,operator_credential_id,operator_binding,payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        plan.planId,
        instance,
        input.targetAccountId,
        plan.sourceGrantId,
        incident.id,
        incident.version,
        actor.credentialId,
        actor.binding,
        plan,
      ],
    )
    await audit(client, actor, 'recovery.proposed', plan.planId, {
      instanceId: instance,
      incidentId: incident.id,
      sourceGrantId: plan.sourceGrantId,
      sourceVersion: plan.expectedVersion,
      targetAccountId: input.targetAccountId,
      patch: plan.patch,
    })
    return { status: 'proposed', mode: 'offline_operations', plan }
  }
  const stored = await loadPlan(client, input, instance)
  if (input.action === 'inspect_recovery') {
    if (
      ['pending', 'approved'].includes(stored.state) &&
      (await clock(client)).getTime() >=
        new Date(stored.payload.expiresAt).getTime()
    ) {
      await client.query(
        "UPDATE authority_recovery_plans SET state='expired' WHERE id=$1",
        [stored.id],
      )
      await audit(client, actor, 'recovery.expired_or_rejected', stored.id, {
        instanceId: instance,
        status: 'expired',
      })
      stored.state = 'expired'
    }
    await audit(client, actor, 'recovery.inspected', stored.id, {
      instanceId: instance,
      targetAccountId: input.targetAccountId,
      state: stored.state,
    })
    return {
      status: stored.state,
      plan: stored.payload,
      technicalAccess: await getTechnicalAccessProfile(
        input.targetAccountId,
        instance,
        client,
      ),
    }
  }
  if (['applied', 'rejected', 'expired'].includes(stored.state))
    throw new Error('Recovery plan is terminal.')
  const now = await clock(client)
  if (now.getTime() >= new Date(stored.payload.expiresAt).getTime()) {
    await client.query(
      "UPDATE authority_recovery_plans SET state='expired' WHERE id=$1",
      [stored.id],
    )
    await audit(client, actor, 'recovery.expired_or_rejected', stored.id, {
      instanceId: instance,
      status: 'expired',
    })
    return { status: 'expired', planId: stored.id }
  }
  if (input.action === 'review_recovery') {
    if (stored.state !== 'pending')
      throw new Error('Recovery plan has already been reviewed.')
    requireIndependent(actor, input.targetAccountId, stored.payload.operatorId)
    if (input.decision === 'reject') {
      await client.query(
        "UPDATE authority_recovery_plans SET state='rejected',reviewer_credential_id=$2,reviewer_binding=$3,reviewed_at=clock_timestamp() WHERE id=$1",
        [stored.id, actor.credentialId, actor.binding],
      )
      await audit(client, actor, 'recovery.expired_or_rejected', stored.id, {
        instanceId: instance,
        status: 'rejected',
      })
      return { status: 'rejected', planId: stored.id }
    }
  } else if (stored.state !== 'approved')
    throw new Error('Recovery plan must be independently approved.')
  const operator = await recheckOperator(client, stored)
  const { incident, context } = await recoverySource(
    client,
    instance,
    input.targetAccountId,
    stored.source_grant_id,
    stored.incident_id,
    operator,
  )
  if (
    incident.version !== stored.incident_version ||
    assessRecoveryPlanFreshness(stored.payload, context, await clock(client))
      .status !== 'fresh'
  )
    throw new Error('Recovery source/plan is no longer fresh.')
  if (input.action === 'review_recovery') {
    await client.query(
      "UPDATE authority_recovery_plans SET state='approved',reviewer_credential_id=$2,reviewer_binding=$3,reviewed_at=clock_timestamp() WHERE id=$1",
      [stored.id, actor.credentialId, actor.binding],
    )
    await audit(client, actor, 'recovery.reviewed', stored.id, {
      instanceId: instance,
      decision: 'approved',
      sourceGrantId: stored.source_grant_id,
      sourceVersion: stored.payload.expectedVersion,
    })
    return {
      status: 'approved',
      planId: stored.id,
      authorizationVerified: true,
    }
  }
  const reviewer = await getAuthorityOperationProfile(
    client,
    { credentialId: stored.reviewer_credential_id! },
    instance,
    input.targetAccountId,
    'recovery.review',
  )
  requireIndependent(reviewer, input.targetAccountId, operator.accountId)
  if (
    canonicalAuthorityJson(reviewer.binding) !==
    canonicalAuthorityJson(stored.reviewer_binding)
  )
    throw new Error('Recovery reviewer authority is no longer fresh.')
  if (actor.accountId === input.targetAccountId)
    throw new Error('Self-recovery application is prohibited.')
  // Lock waits may cross credential/grant expiry. Check every actor again at
  // application time; held source locks prevent revocation races.
  for (const [subject, capability] of [
    [actor, 'recovery.apply'],
    [operator, 'recovery.propose'],
    [reviewer, 'recovery.review'],
  ] as const) {
    const current = await getAuthorityOperationProfile(
      client,
      { credentialId: subject.credentialId },
      instance,
      input.targetAccountId,
      capability,
    )
    if (
      canonicalAuthorityJson(current.binding) !==
      canonicalAuthorityJson(subject.binding)
    )
      throw new Error('Recovery authority is no longer fresh.')
  }
  // Apply the immutable stored reviewed patch, never regenerated content. The
  // predicate rechecks expiry at the actual write, after all lock waits.
  const {
    rows: [applied],
  } = await client.query(
    `UPDATE authority_technical_grants SET state=$2,expires_at=$3,capabilities=$4 WHERE id=$1 AND version=$5 AND state='locked' AND expires_at>clock_timestamp() AND $3::timestamptz>clock_timestamp() RETURNING version`,
    [
      stored.source_grant_id,
      stored.payload.patch.state,
      stored.payload.patch.expiresAt,
      stored.payload.patch.capabilities,
      stored.payload.expectedVersion,
    ],
  )
  if (!applied) throw new Error('Recovery source/plan is no longer fresh.')
  await client.query(
    "UPDATE authority_recovery_plans SET state='applied',applied_at=clock_timestamp() WHERE id=$1",
    [stored.id],
  )
  await audit(client, actor, 'recovery.applied', stored.id, {
    instanceId: instance,
    incidentId: stored.incident_id,
    targetAccountId: input.targetAccountId,
    sourceGrantId: stored.source_grant_id,
    sourceVersion: stored.payload.expectedVersion,
    newVersion: applied.version,
    reviewerBinding: reviewer.binding,
    before: {
      state: context.grant!.state,
      expiresAt: context.grant!.expiresAt,
      capabilities: context.grant!.capabilities,
    },
    after: stored.payload.patch,
  })
  return {
    status: 'applied',
    planId: stored.id,
    grantVersion: applied.version,
    expiresAt: stored.payload.patch.expiresAt,
  }
}

// No fixture fallback or HTTP adapter. All transitions, audit and replay records
// commit together. Caller supplies a trusted offline token and explicit DB pool.
export async function runAuthorityOperation(
  pool: Pool,
  config: { token: unknown; instanceId: string },
  value: unknown,
) {
  if (!pool || typeof pool.connect !== 'function')
    throw new Error('PostgreSQL is required for authority operations.')
  const input = validateInput(value)
  if (!bounded(config.instanceId))
    throw new Error('Explicit authority instance is required.')
  const client = await pool.connect()
  try {
    await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE')
    await client.query("SET LOCAL statement_timeout='30s'")
    const actor = await getAuthorityOperationProfile(
      client,
      { token: config.token },
      config.instanceId,
      input.targetAccountId,
      capabilities[input.action],
    )
    const key = [
      actor.credentialId,
      config.instanceId,
      input.action,
      input.idempotencyKey,
    ]
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      canonicalAuthorityJson(key),
    ])
    // The idempotency lock can wait past an authority validity boundary.
    await getAuthorityOperationProfile(
      client,
      { credentialId: actor.credentialId },
      config.instanceId,
      input.targetAccountId,
      capabilities[input.action],
    )
    const requestHash = digest(input)
    const {
      rows: [replay],
    } = await client.query(
      'SELECT request_hash,result FROM authority_operation_replays WHERE credential_id=$1 AND instance_id=$2 AND action=$3 AND idempotency_key=$4',
      key,
    )
    const isInspection = [
      'inspect_recovery',
      'assess_authority_review',
    ].includes(input.action)
    if (replay && !isInspection) {
      if (replay.request_hash !== requestHash)
        throw new Error(
          'Idempotency key belongs to a different operation payload.',
        )
      // Reading a replay can also wait. Authenticate again before returning
      // historical evidence; replay does not confer new authority.
      await getAuthorityOperationProfile(
        client,
        { credentialId: actor.credentialId },
        config.instanceId,
        input.targetAccountId,
        capabilities[input.action],
      )
      await client.query('COMMIT')
      return replay.result as Record<string, unknown>
    }
    const result = await execute(client, actor, input, config.instanceId)
    if (!isInspection)
      await client.query(
        'INSERT INTO authority_operation_replays(credential_id,instance_id,action,idempotency_key,request_hash,result) VALUES($1,$2,$3,$4,$5,$6)',
        [...key, requestHash, result],
      )
    // Audit, source locks and replay persistence can all wait. Recheck after
    // the final write so expiry rolls state, audit and replay back together.
    await getAuthorityOperationProfile(
      client,
      { credentialId: actor.credentialId },
      config.instanceId,
      input.targetAccountId,
      capabilities[input.action],
    )
    if (['approved', 'applied'].includes(String(result.status))) {
      const stored = await loadPlan(client, input, config.instanceId)
      const operator = await recheckOperator(client, stored)
      const reviewer = await getAuthorityOperationProfile(
        client,
        { credentialId: stored.reviewer_credential_id! },
        config.instanceId,
        input.targetAccountId,
        'recovery.review',
      )
      requireIndependent(reviewer, input.targetAccountId, operator.accountId)
      if (
        canonicalAuthorityJson(reviewer.binding) !==
          canonicalAuthorityJson(stored.reviewer_binding) ||
        (await clock(client)).getTime() >=
          new Date(stored.payload.expiresAt).getTime()
      )
        throw new Error('Recovery authority/plan is no longer fresh.')
    }
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
