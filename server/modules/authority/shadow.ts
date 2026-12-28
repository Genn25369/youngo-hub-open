import {
  deriveHubAuthority,
  derivePlatformAuthority,
  SESSION_PUBLISHER_ROLE,
  type PlatformMembership,
} from './policy.ts'
import { WORKING_GROUPS } from '../../../shared/workingGroups.js'
import { createHash } from 'node:crypto'
import {
  compareConnector,
  type ConnectorSourceFacts,
} from './connectorShadow.ts'
import {
  compareOrganizationSeats,
  type SourceOrganizationSeat,
} from './organizationShadow.ts'

export const AUTHORITY_SHADOW_POLICY = 'authority-shadow-v3'
export interface SourceAssignment {
  id: string
  scope_type: string
  scope_id: string
  role: string
  status: string
  starts_at: Date | string
  ends_at: Date | string | null
  assigned_by: string | null
  evidence_present: boolean
  updated_at?: Date | string
  source_fingerprint?: string
  scope_reference?: 'exists' | 'missing' | 'source_unavailable'
}
export interface AuthoritySnapshot {
  account: PlatformMembership & { id: string }
  assignments: SourceAssignment[]
  bodyScopes: readonly string[]
  organizationSeats?: SourceOrganizationSeat[]
  connectorSource?: ConnectorSourceFacts
  negotiationAssignmentScopes?: 'supported' | 'excluded' | 'unverified'
}
type Mapping = { role: string; capabilities: (scope: string) => string[] }
const fixed =
  (...capabilities: string[]) =>
  () =>
    capabilities
const teams: Record<string, Mapping> = {
  membership_team: {
    role: 'membership_reviewer',
    capabilities: fixed(
      'membership.review',
      'points.award',
      'intelligence.contacts.read',
    ),
  },
  gys_policy_team: {
    role: 'gys_manager',
    capabilities: fixed('gys.manage', 'intelligence.contacts.read'),
  },
  content_editor: {
    role: 'website_editor',
    capabilities: fixed('content.draft'),
  },
  content_publisher: {
    role: 'website_publisher',
    capabilities: fixed('content.review', 'content.publish'),
  },
  partnerships: { role: 'partnership_coordinator', capabilities: fixed() },
}
const negotiationRoles: Record<string, string[]> = {
  reviewer: ['read', 'evidence.review', 'candidates.review'],
  applier: ['read', 'candidates.apply'],
  grant_manager: ['read', 'grants.manage'],
  process_facilitator: ['read', 'process.record'],
  transmitter: ['read', 'transmission.record'],
}
function mapping(row: SourceAssignment): Mapping | null {
  if (row.scope_type === 'team' && row.role === 'member')
    return Object.hasOwn(teams, row.scope_id) ? teams[row.scope_id] : null
  if (
    row.scope_type === 'working_group' &&
    ['contact', 'lead'].includes(row.role)
  )
    return {
      role: row.role === 'contact' ? 'wg_contact' : 'wg_lead',
      capabilities: (scope) => [
        `wg.manage:${scope}`,
        'intelligence.contacts.read',
      ],
    }
  if (row.scope_type === 'working_group' && row.role === SESSION_PUBLISHER_ROLE)
    return {
      role: 'wg_session_publisher',
      capabilities: (scope) => [`wg.sessions:${scope}`],
    }
  if (
    row.scope_type === 'body' &&
    ['member', 'coordinator', 'contact_point', 'liaison'].includes(row.role)
  )
    return { role: `body_${row.role}`, capabilities: fixed() }
  if (
    ['negotiation_track', 'negotiation_project'].includes(row.scope_type) &&
    Object.hasOwn(negotiationRoles, row.role)
  )
    return {
      role: `negotiation_${row.role}`,
      capabilities: (scope) =>
        negotiationRoles[row.role].map(
          (action) => `negotiations.${action}:${row.scope_type}:${scope}`,
        ),
    }
  return null
}
function activeAt(row: SourceAssignment, now: Date) {
  const start = new Date(row.starts_at).getTime()
  const end = row.ends_at === null ? Infinity : new Date(row.ends_at).getTime()
  return (
    row.status === 'active' &&
    Number.isFinite(start) &&
    start <= now.getTime() &&
    end > now.getTime()
  )
}
function eligible(account: PlatformMembership) {
  return (
    account.membership_track === 'constituency_work' &&
    account.constituency_work_status === 'active' &&
    ['active', 'renewal_due'].includes(account.membership_status) &&
    account.hub_access_status === 'active'
  )
}
function membershipEligibility(account: PlatformMembership) {
  const issues: string[] = []
  if (account.membership_track !== 'constituency_work')
    issues.push('membership_track_not_constituency_work')
  if (account.constituency_work_status !== 'active')
    issues.push('constituency_work_not_active')
  if (!['active', 'renewal_due'].includes(account.membership_status))
    issues.push('membership_status_not_eligible')
  if (account.hub_access_status !== 'active')
    issues.push('hub_access_not_active')
  return { eligible: eligible(account), issues }
}
function operationalCapabilities(
  account: PlatformMembership,
  assignments: SourceAssignment[],
) {
  const access = derivePlatformAuthority(account, assignments)
  if (!access) return []
  const caps: string[] = []
  if (access.admin) caps.push('operational.admin')
  if (access.membership) caps.push('operational.membership')
  if (access.partnerships) caps.push('operational.partnerships')
  if (access.publisher) caps.push('operational.publish')
  for (const scope of new Set(
    assignments
      .filter((row) => row.scope_type === 'body')
      .map((row) => row.scope_id),
  )) {
    if (access.participates(scope))
      caps.push(`operational.participate:${scope}`)
    if (access.manages(scope)) caps.push(`operational.manage:${scope}`)
  }
  return caps
}
const sorted = (values: Iterable<string>) => [...new Set(values)].sort()
const safeIso = (value: Date | string) =>
  Number.isFinite(new Date(value).getTime())
    ? new Date(value).toISOString()
    : null
function validScope(row: SourceAssignment, snapshot: AuthoritySnapshot) {
  if (row.scope_type === 'working_group')
    return WORKING_GROUPS.some((group) => group.slug === row.scope_id)
  if (row.scope_type === 'team') return Object.hasOwn(teams, row.scope_id)
  if (row.scope_type === 'body')
    return snapshot.bodyScopes.includes(row.scope_id)
  // Project/track references and delegation have not been approved for mapping.
  return false
}

// A provisional comparison, never an authorization result. Source IDs and
// evidence-presence facts are retained; evidence text and account contacts are not.
export function compareAuthority(
  snapshot: AuthoritySnapshot,
  now = new Date(),
) {
  if (!Number.isFinite(now.getTime()))
    throw new Error('Invalid shadow evaluation time.')
  const { account, assignments } = snapshot
  const membership = membershipEligibility(account)
  const organizations = compareOrganizationSeats(
    snapshot.organizationSeats || [],
    account.role,
  )
  const currentRows = assignments.filter((row) => activeAt(row, now))
  const connector = compareConnector(
    account,
    snapshot.connectorSource,
    currentRows,
  )
  const legacyHub = deriveHubAuthority({
    role: account.role,
    teamRoles: currentRows
      .filter((row) => row.scope_type === 'team')
      .map((row) => row.scope_id),
    wgAssignments: currentRows
      .filter((row) => row.scope_type === 'working_group')
      .map((row) => ({ wgSlug: row.scope_id, role: row.role })),
    negotiationAssignments: currentRows
      .filter((row) =>
        ['negotiation_track', 'negotiation_project'].includes(row.scope_type),
      )
      .map((row) => ({
        scopeType: row.scope_type,
        scopeId: row.scope_id,
        role: row.role,
      })),
  })
  const current = sorted([
    ...legacyHub.capabilities,
    ...operationalCapabilities(account, currentRows),
    ...organizations.current,
  ])
  const capabilities = new Set<string>()
  if (
    account.hub_access_status === 'active' &&
    !['expired', 'terminated', 'rejected'].includes(account.membership_status)
  )
    [
      'hub.read',
      'intelligence.query',
      'intelligence.writeback.propose',
    ].forEach((cap) => capabilities.add(cap))
  // Technical maintenance stays distinct from appointing, voting or publishing.
  if (
    account.role === 'admin' &&
    account.hub_access_status === 'active' &&
    !['expired', 'terminated', 'rejected'].includes(account.membership_status)
  )
    [
      'platform.manage',
      'accounts.manage',
      'audit.read',
      'operational.admin',
    ].forEach((cap) => capabilities.add(cap))
  const candidates: SourceAssignment[] = []
  const grants = assignments.map((row) => {
    const match = mapping(row)
    // Explain every source issue, independently of the legacy first-failure
    // disposition below. These facts cannot authorize a request or backfill.
    const issues: string[] = []
    if (!match) issues.push('unmapped_role')
    if (
      ['negotiation_track', 'negotiation_project'].includes(row.scope_type) &&
      row.scope_reference === 'exists'
    )
      issues.push('scope_exists_mapping_requires_review')
    else if (!validScope(row, snapshot))
      issues.push('invalid_or_unverified_scope')
    if (row.status !== 'active') issues.push('assignment_not_active')
    const start = new Date(row.starts_at).getTime()
    if (!Number.isFinite(start)) issues.push('assignment_start_invalid')
    else if (start > now.getTime()) issues.push('assignment_not_started')
    if (row.ends_at === null) issues.push('missing_validity_end')
    else {
      const end = new Date(row.ends_at).getTime()
      if (!Number.isFinite(end)) issues.push('assignment_end_invalid')
      else if (end <= now.getTime()) issues.push('assignment_expired')
    }
    issues.push(...membership.issues)
    if (!row.evidence_present) issues.push('appointment_evidence_missing')
    if (!row.assigned_by) issues.push('appointing_actor_missing')
    let disposition = 'candidate'
    if (!match) disposition = 'unmapped_role'
    else if (
      ['negotiation_track', 'negotiation_project'].includes(row.scope_type) &&
      row.scope_reference === 'exists'
    )
      disposition = 'scope_exists_mapping_requires_review'
    else if (!validScope(row, snapshot))
      disposition = 'invalid_or_unverified_scope'
    else if (!activeAt(row, now)) disposition = 'inactive_or_outside_validity'
    else if (!eligible(account)) disposition = 'membership_ineligible'
    else if (row.ends_at === null) disposition = 'missing_validity_end'
    else if (!row.evidence_present || !row.assigned_by)
      disposition = 'missing_appointment_provenance'
    if (disposition === 'candidate' && match) {
      candidates.push(row)
      match.capabilities(row.scope_id).forEach((cap) => capabilities.add(cap))
    }
    return {
      sourceId: row.id,
      sourceUpdatedAt: row.updated_at ? safeIso(row.updated_at) : null,
      source: 'account_assignments',
      scopeType: row.scope_type,
      scopeId: row.scope_id,
      sourceRole: row.role,
      mappedRole: match?.role || null,
      disposition,
      issues,
      evidencePresent: row.evidence_present,
      appointingActorPresent: Boolean(row.assigned_by),
      startsAt: safeIso(row.starts_at),
      endsAt: row.ends_at === null ? null : safeIso(row.ends_at),
      status: row.status,
      scopeReference: row.scope_reference || null,
    }
  })
  const operational = operationalCapabilities(account, candidates)
  // Operational admin is subject to the candidate membership gate above.
  operational
    .filter((cap) => cap !== 'operational.admin')
    .forEach((cap) => capabilities.add(cap))
  const proposed = sorted(capabilities)
  const sourceFingerprints = new Map(
    assignments.map((row) => [row.id, row.source_fingerprint]),
  )
  const seatFingerprints = new Map(
    (snapshot.organizationSeats || []).map((row) => [
      row.id,
      row.source_fingerprint,
    ]),
  )
  const snapshotId = createHash('sha256')
    .update(
      JSON.stringify({
        policyVersion: AUTHORITY_SHADOW_POLICY,
        membershipEligibility: membership,
        account: {
          id: account.id,
          role: account.role,
          membershipTrack: account.membership_track,
          workStatus: account.constituency_work_status,
          membershipStatus: account.membership_status,
          hubAccessStatus: account.hub_access_status,
        },
        assignments: grants
          .map((grant) => ({
            ...grant,
            sourceFingerprint: sourceFingerprints.get(grant.sourceId) || null,
          }))
          .sort((a, b) =>
            a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0,
          ),
        bodyScopes: sorted(snapshot.bodyScopes),
        connectorSource: snapshot.connectorSource
          ? {
              demoAccount: snapshot.connectorSource.demoAccount,
              individual: snapshot.connectorSource.individual,
              emailVerified: snapshot.connectorSource.emailVerified,
              operatorAllowlisted: snapshot.connectorSource.operatorAllowlisted,
              claims: snapshot.connectorSource.claims
                .map((claim) => ({ kind: claim.kind, wgSlug: claim.wgSlug }))
                .sort((a, b) =>
                  JSON.stringify(a).localeCompare(JSON.stringify(b)),
                ),
            }
          : null,
        connector,
        negotiationAssignmentScopes:
          snapshot.negotiationAssignmentScopes || 'unverified',
        organizationCoverage: snapshot.organizationSeats
          ? 'loaded'
          : 'not_loaded',
        organizationSelection: organizations.selection,
        organizationSeats: organizations.grants
          .map((grant) => ({
            ...grant,
            sourceFingerprint: seatFingerprints.get(grant.sourceId) || null,
          }))
          .sort((a, b) =>
            a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0,
          ),
      }),
    )
    .digest('hex')
  return {
    mode: 'shadow' as const,
    policyVersion: AUTHORITY_SHADOW_POLICY,
    authoritative: false as const,
    cutoverSupported: false as const,
    reviewStatus: 'unreviewed' as const,
    membershipEligibility: membership,
    accountId: account.id,
    snapshotId,
    fingerprintCoverage: [
      ...assignments,
      ...(snapshot.organizationSeats || []),
    ].every((row) => /^[a-f0-9]{64}$/.test(row.source_fingerprint || ''))
      ? ('complete' as const)
      : ('partial' as const),
    evaluatedAt: now.toISOString(),
    current,
    proposed,
    gained: proposed.filter((cap) => !current.includes(cap)),
    lost: current.filter((cap) => !capabilities.has(cap)),
    grants,
    organizationCoverage: snapshot.organizationSeats ? 'loaded' : 'not_loaded',
    organizationSelection: organizations.selection,
    organizationSeats: organizations.grants,
    connector,
    negotiationAssignmentScopes:
      snapshot.negotiationAssignmentScopes || 'unverified',
    blockers: [
      'mapping_requires_human_review',
      'ngo_delegation_not_modelled',
      'substitute_seats_not_modelled',
      'connector_roster_not_modelled',
      'negotiation_scope_references_not_verified',
      ...(snapshot.negotiationAssignmentScopes === 'excluded'
        ? ['negotiation_assignment_schema_excludes_scopes']
        : []),
      'operator_recovery_requires_technical_privilege_separation',
      ...(organizations.selection === 'ambiguous_latest_active_seat'
        ? ['ngo_current_scope_selection_ambiguous']
        : []),
    ],
  }
}
