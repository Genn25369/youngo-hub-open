import { inventoryNegotiationReferences } from './negotiationShadowRepository.ts'
import type { PoolClient } from 'pg'
import { createHash } from 'node:crypto'
import {
  loadMandateRoster,
  normalizeMandateEmail,
} from '../../lib/mandateRoster.js'
import { operatorIdSet } from '../../lib/agentKeys.js'
import type { SourceOrganizationSeat } from './organizationShadow.ts'
import {
  compareAuthority,
  type AuthoritySnapshot,
  type SourceAssignment,
} from './shadow.ts'

export async function loadAuthorityShadowReport(
  client: PoolClient,
  accountId: string,
  now: Date,
  sources: {
    mandates?: { email: string; kind: string; wgSlug?: string | null }[]
    operatorIds?: Set<string>
  } = {},
) {
  const { rows: accounts } = await client.query<AuthoritySnapshot['account']>(
    `SELECT id,role,membership_track,constituency_work_status,membership_status,hub_access_status FROM hub_accounts WHERE id=$1`,
    [accountId],
  )
  if (!accounts[0]) return null
  const { rows: assignments } = await client.query<SourceAssignment>(
    `SELECT id,scope_type,scope_id,role,status,starts_at,ends_at,assigned_by,updated_at,
       length(trim(appointment_evidence)) > 0 AS evidence_present,
       encode(sha256(convert_to(json_build_array(id,scope_type,scope_id,role,status,extract(epoch FROM starts_at),extract(epoch FROM ends_at),assigned_by,extract(epoch FROM updated_at),appointment_evidence)::text,'UTF8')),'hex') AS source_fingerprint
     FROM account_assignments WHERE account_id=$1 ORDER BY scope_type,scope_id,role,id`,
    [accountId],
  )
  await inventoryNegotiationReferences(client, assignments)
  const { rows: constraints } = await client.query<{ definition: string }>(
    `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
     WHERE conrelid='account_assignments'::regclass AND conname='account_assignments_scope_type_check'`,
  )
  const negotiationAssignmentScopes = constraints[0]
    ? ['negotiation_track', 'negotiation_project'].every((scope) =>
        constraints[0].definition.includes(`'${scope}'`),
      )
      ? 'supported'
      : 'excluded'
    : 'unverified'
  const mandates = sources.mandates ?? loadMandateRoster().mandates
  const emailDigests = mandates.map((item: { email: string }) =>
    createHash('sha256')
      .update(normalizeMandateEmail(item.email))
      .digest('hex'),
  )
  const { rows: connectorFacts } = await client.query<{
    demo: boolean
    individual: boolean
    verified: boolean
    matches: number[]
  }>(
    `SELECT lower(btrim(email)) LIKE '%@youngo.demo' AS demo,
       entity_type='individual' AS individual, email_verified_at IS NOT NULL AS verified,
       ARRAY(SELECT ordinality::int FROM unnest($2::text[]) WITH ORDINALITY AS roster(digest,ordinality)
         WHERE digest=encode(sha256(convert_to(lower(btrim(a.email)),'UTF8')),'hex')) AS matches
     FROM hub_accounts a WHERE id=$1`,
    [accountId, emailDigests],
  )
  const facts = connectorFacts[0]
  const connectorSource = {
    demoAccount: facts.demo,
    individual: facts.individual,
    emailVerified: facts.verified,
    operatorAllowlisted: (sources.operatorIds ?? operatorIdSet()).has(
      accountId,
    ),
    claims: facts.matches.map((index) => ({
      kind: String(mandates[index - 1].kind),
      wgSlug: mandates[index - 1].wgSlug || null,
    })),
  }
  const { rows: bodies } = await client.query<{ id: string }>(
    'SELECT id FROM platform_bodies ORDER BY id',
  )
  const { rows: organizationSeats } =
    await client.query<SourceOrganizationSeat>(
      `SELECT id,org_account_id,seat_role,status,accepted_at,
       encode(sha256(convert_to(json_build_array(id,org_account_id,member_account_id,seat_role,status,extract(epoch FROM accepted_at))::text,'UTF8')),'hex') AS source_fingerprint
     FROM ngo_seats WHERE member_account_id=$1 ORDER BY id`,
      [accountId],
    )
  return compareAuthority(
    {
      account: accounts[0],
      assignments,
      bodyScopes: bodies.map((body) => body.id),
      organizationSeats,
      connectorSource,
      negotiationAssignmentScopes,
    },
    now,
  )
}
