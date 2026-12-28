import type { PlatformMembership } from './policy.ts'
import type { SourceAssignment } from './shadow.ts'

export interface ConnectorSourceFacts {
  demoAccount: boolean
  individual: boolean
  emailVerified: boolean
  operatorAllowlisted: boolean
  claims: { kind: string; wgSlug: string | null }[]
}

// Diagnostic eligibility only: no keys, key hashes, sessions or credential
// epochs are loaded. A real call still needs service authentication and a valid key.
export function compareConnector(
  account: PlatformMembership,
  source: ConnectorSourceFacts | undefined,
  currentAssignments: SourceAssignment[],
) {
  if (!source)
    return {
      coverage: 'not_loaded',
      gate: 'source_not_loaded',
      connectorRole: null,
      tools: [] as string[],
      groups: [] as string[],
      keyValidityInspected: false,
    }
  const blocked = ['expired', 'terminated', 'rejected'].includes(
    account.membership_status,
  )
  let gate: string | null = null
  let connectorRole: string | null = null
  if (source.demoAccount) gate = 'demo_account'
  else if (
    account.hub_access_status === 'suspended' ||
    ['expired', 'terminated'].includes(account.membership_status)
  )
    gate = 'membership_blocked'
  else if (!source.individual) gate = 'not_on_roster'
  else if (source.claims.length && blocked) gate = 'membership_blocked'
  else if (source.claims.length && !source.emailVerified) gate = 'pending_email'
  else if (source.operatorAllowlisted && account.role === 'admin')
    connectorRole = 'operator'
  else if (
    source.claims.length &&
    source.emailVerified &&
    !blocked &&
    account.role === 'focal_point'
  )
    connectorRole = 'focal_point'
  else if (
    source.claims.length &&
    source.emailVerified &&
    !blocked &&
    account.role === 'wg_contact'
  )
    connectorRole = 'contact_point'
  else gate = account.role === 'admin' ? 'operator_required' : 'not_on_roster'
  const claimedGroups = [
    ...new Set(
      source.claims
        .filter((claim) => claim.kind === 'wg_contact' && claim.wgSlug)
        .map((claim) => claim.wgSlug as string),
    ),
  ].sort()
  const groups = connectorRole
    ? claimedGroups.filter((scope) =>
        currentAssignments.some(
          (row) =>
            row.scope_type === 'working_group' &&
            row.scope_id === scope &&
            ['contact', 'lead'].includes(row.role),
        ),
      )
    : []
  const tools: string[] = []
  if (connectorRole) {
    tools.push('whoami')
    if (connectorRole === 'operator')
      tools.push('constituency_status', 'mandate_gaps', 'mandate_gap_email')
    if (connectorRole === 'focal_point') tools.push('constituency_status')
    // These names may be advertised even when every WG action is denied.
    if (claimedGroups.length)
      tools.push(
        'list_my_groups',
        'list_wg_activity',
        'add_wg_activity',
        'list_wg_joiners',
        'get_wg_briefing',
        'list_wg_updates',
        'propose_wg_update',
      )
  }
  return {
    coverage: 'loaded',
    gate,
    connectorRole,
    tools: tools.sort(),
    groups,
    keyValidityInspected: false,
  }
}
