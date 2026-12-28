export interface AssignmentRecord {
  scope_type: string
  scope_id: string
  role: string
}

export interface WgAssignment {
  wgSlug: string
  role: string
}

// May publish one working group's sessions, nothing else. Never a mandate, so
// it is kept out of wgAssignments, which every consumer reads as management.
export const SESSION_PUBLISHER_ROLE = 'session_publisher'

export interface NegotiationAssignment {
  scopeType: string
  scopeId: string
  role: string
}

export interface HubAuthorityInput {
  role: string
  teamRoles: readonly string[]
  wgAssignments: readonly WgAssignment[]
  negotiationAssignments: readonly NegotiationAssignment[]
}

export interface HubAccessProfile {
  teamRoles: string[]
  wgAssignments: WgAssignment[]
  sessionWgs: string[]
  negotiationAssignments: NegotiationAssignment[]
  capabilities: string[]
  manageAllWgs: boolean
  isFocalPoint: boolean
  isMandateHolder: boolean
}

export interface PlatformMembership {
  role: string
  membership_track: string
  constituency_work_status: string
  membership_status: string
  hub_access_status: string
}

// Inputs are current source-side records. Validity filtering belongs to the
// repository; this function neither reads storage nor invents new mandates.
export function derivePlatformAuthority(
  current: PlatformMembership | undefined,
  rows: AssignmentRecord[],
) {
  if (
    !current ||
    current.hub_access_status === 'suspended' ||
    ['expired', 'terminated'].includes(current.membership_status)
  )
    return null
  const cw =
    current.membership_track === 'constituency_work' &&
    current.constituency_work_status === 'active' &&
    ['active', 'renewal_due'].includes(current.membership_status) &&
    current.hub_access_status === 'active'
  const team = (name: string) =>
    cw && rows.some((r) => r.scope_type === 'team' && r.scope_id === name)
  const participates = (id: string) =>
    cw && rows.some((r) => r.scope_type === 'body' && r.scope_id === id)
  const manages = (id: string) =>
    cw &&
    rows.some(
      (r) =>
        r.scope_type === 'body' &&
        r.scope_id === id &&
        ['coordinator', 'contact_point', 'liaison'].includes(r.role),
    )
  return {
    rows,
    cw,
    admin: current.role === 'admin',
    membership: team('membership_team'),
    partnerships: team('partnerships'),
    publisher: team('content_publisher'),
    participates,
    manages,
  }
}

export function deriveHubAuthority({
  role,
  teamRoles: roles,
  wgAssignments: allWgAssignments,
  negotiationAssignments,
}: HubAuthorityInput): HubAccessProfile {
  const wgAssignments = allWgAssignments.filter(
    (item) => item.role !== SESSION_PUBLISHER_ROLE,
  )
  const sessionWgs = [
    ...new Set(
      allWgAssignments
        .filter((item) => item.role === SESSION_PUBLISHER_ROLE)
        .map((item) => item.wgSlug),
    ),
  ].sort()
  const teamRoles = new Set(roles)
  const capabilities = new Set([
    'hub.read',
    'intelligence.query',
    'intelligence.writeback.propose',
  ])
  if (role === 'admin')
    [
      'platform.manage',
      'accounts.manage',
      'audit.read',
      'ngo.manage_all',
      'points.award',
      'content.draft',
      'content.review',
      'content.publish',
      'intelligence.operations.read',
      'intelligence.writeback.approve',
      'intelligence.writeback.apply',
      'notifications.send',
      // Targeted external mail is admin-only. Do not infer this from
      // reach.everyone, operational liaison, or working-group contact status.
      // Widen it only by editing this list.
      'mail.external.send',
    ].forEach((x) => capabilities.add(x))
  if (role === 'focal_point') {
    capabilities.add('constituency.coordinate')
    capabilities.add('points.award')
  }
  if (teamRoles.has('membership_team')) {
    capabilities.add('membership.review')
    capabilities.add('points.award')
  }
  if (teamRoles.has('gys_policy_team')) {
    capabilities.add('gys.manage')
  }
  if (teamRoles.has('content_editor')) capabilities.add('content.draft')
  if (teamRoles.has('content_publisher')) {
    capabilities.add('content.review')
    capabilities.add('content.publish')
  }
  if (
    ['admin', 'focal_point', 'wg_contact', 'ngo_admin'].includes(role) ||
    wgAssignments.length ||
    teamRoles.has('membership_team') ||
    teamRoles.has('gys_policy_team')
  )
    capabilities.add('intelligence.contacts.read')
  for (const item of wgAssignments) capabilities.add(`wg.manage:${item.wgSlug}`)
  for (const slug of sessionWgs) capabilities.add(`wg.sessions:${slug}`)
  for (const item of negotiationAssignments) {
    const scope = `${item.scopeType}:${item.scopeId}`
    capabilities.add(`negotiations.read:${scope}`)
    if (item.role === 'reviewer') {
      capabilities.add(`negotiations.evidence.review:${scope}`)
      capabilities.add(`negotiations.candidates.review:${scope}`)
    }
    if (item.role === 'applier')
      capabilities.add(`negotiations.candidates.apply:${scope}`)
    if (item.role === 'grant_manager')
      capabilities.add(`negotiations.grants.manage:${scope}`)
    if (item.role === 'process_facilitator')
      capabilities.add(`negotiations.process.record:${scope}`)
    if (item.role === 'transmitter')
      capabilities.add(`negotiations.transmission.record:${scope}`)
  }
  return {
    teamRoles: [...teamRoles],
    wgAssignments: [...wgAssignments],
    sessionWgs,
    negotiationAssignments: [...negotiationAssignments],
    capabilities: [...capabilities],
    manageAllWgs: role === 'admin',
    isFocalPoint: role === 'focal_point',
    isMandateHolder: capabilities.has('intelligence.contacts.read'),
  }
}
