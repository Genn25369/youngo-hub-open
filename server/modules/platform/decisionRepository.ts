import type { PoolClient } from 'pg'
import type {
  DecisionSnapshot,
  planDecisionTransition,
  UnresolvedFlags,
} from './decisionPolicy.ts'
import { fail } from './validation.ts'

export async function lockDecision(client: PoolClient, id: string) {
  const { rows } = await client.query<
    DecisionSnapshot & {
      body_id: string
      title: string
      policy_version: string
    }
  >('SELECT * FROM platform_decisions WHERE id=$1 FOR UPDATE', [id])
  return rows[0]
}

export async function unresolvedDecisionFlags(
  client: PoolClient,
  id: string,
): Promise<UnresolvedFlags> {
  const { rows } = await client.query<UnresolvedFlags>(
    `SELECT
      EXISTS(SELECT 1 FROM platform_contributions WHERE decision_id=$1 AND kind='red' AND resolution IS NULL) AS red,
      EXISTS(SELECT 1 FROM platform_contributions WHERE decision_id=$1 AND kind='grey' AND resolution IS NULL) AS grey`,
    [id],
  )
  return rows[0]
}

// Caller owns the transaction and locked source version. Persist the evaluated
// plan directly; audit and follow-up task creation happen before its commit.
export async function persistDecisionTransition(
  client: PoolClient,
  id: string,
  plan: ReturnType<typeof planDecisionTransition>,
) {
  const { next, deadline, reason, evidence, electorate, forVotes, against } =
    plan
  const result = await client.query<{ version: number }>(
    `UPDATE platform_decisions SET stage=$2,deadline_at=$3,outcome=$4,outcome_evidence=$5,electorate_size=$6,votes_for=$7,votes_against=$8,version=version+1,updated_at=now() WHERE id=$1 AND version=$9 RETURNING version`,
    [
      id,
      next,
      deadline,
      ['adopted', 'not_adopted', 'withdrawn'].includes(next) ? reason : null,
      evidence || null,
      electorate,
      forVotes,
      against,
      plan.expectedVersion,
    ],
  )
  if (!result.rowCount)
    fail(409, 'The proposal changed. Review its current version.')
  return result.rows[0].version
}
