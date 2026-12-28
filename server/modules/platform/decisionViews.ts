import type { PoolClient } from 'pg'

export interface DecisionRegisterRow {
  id: string
  title: string
  proposal: string
  outcome: string | null
  policyVersion: string
  version: number
  status: string
  decidedAt: Date | null
}

// One public predicate shared by the maintained register and older Council API.
// Whitelist reviewed content; do not join accounts or expose audit reasons.
export async function publishedDecisionRows(
  client: Pick<PoolClient, 'query'>,
  id: string | null = null,
) {
  return client.query<DecisionRegisterRow>(
    `SELECT d.id,d.title,d.proposal,d.outcome,d.policy_version AS "policyVersion",d.version,d.stage AS status,
      (SELECT max(a.created_at) FROM governance_audit a WHERE a.target_type='platform' AND a.target_id=d.id::text AND a.action='decision.adopted') AS "decidedAt"
     FROM platform_decisions d WHERE d.is_public=true AND d.stage='adopted' AND ($1::text IS NULL OR d.id::text=$1)
     ORDER BY d.updated_at DESC,d.id LIMIT 200`,
    [id],
  )
}

export function councilDecisionView(row: DecisionRegisterRow) {
  return {
    id: row.id,
    slug: row.id,
    source: 'operational',
    title: row.title,
    summary: row.proposal,
    status: row.status,
    policyVersion: row.policyVersion,
    version: row.version,
    decidedAt: row.decidedAt,
    outcomeNote: row.outcome,
    // No fabricated author identity, historic phases or external final text.
    proposer: null,
    statusLog: [],
    inputDeadline: null,
    objectionDeadline: null,
    respondNote: null,
    proposalUrl: null,
    finalUrl: null,
  }
}
