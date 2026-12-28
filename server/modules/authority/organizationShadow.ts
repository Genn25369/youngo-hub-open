import {
  canReadNgo,
  canWriteNgoRequests,
  canManageNgoSeats,
} from '../../lib/authorization.js'

// Whitelist only grant facts. Never load invitation secrets or personal contacts.
export interface SourceOrganizationSeat {
  id: string
  org_account_id: string
  seat_role: string
  status: string
  accepted_at: Date | string | null
  source_fingerprint?: string
}
const iso = (value: Date | string | null) =>
  value !== null && Number.isFinite(new Date(value).getTime())
    ? new Date(value).toISOString()
    : null

export function compareOrganizationSeats(
  seats: readonly SourceOrganizationSeat[],
  role: string,
) {
  // Preserve the resolver's newest active seat, including an affiliate masking
  // an older portal seat. Admin access needs an explicit requested org; it is
  // not an enumerated delegation and remains an unresolved release gate.
  const active = seats.filter((seat) => seat.status === 'active')
  active.sort((a, b) => {
    const left = iso(a.accepted_at)
    const right = iso(b.accepted_at)
    if (left === right) return 0
    if (left === null) return 1
    if (right === null) return -1
    return left > right ? -1 : 1
  })
  const selected = role === 'admin' ? null : active[0] || null
  const tied = Boolean(
    selected &&
    active.length > 1 &&
    iso(selected.accepted_at) === iso(active[1].accepted_at),
  )
  const current: string[] = []
  if (selected && !tied) {
    const context = { seatRole: selected.seat_role, isAdmin: false }
    if (canReadNgo(context)) current.push(`ngo.read:${selected.org_account_id}`)
    if (canWriteNgoRequests(context))
      current.push(`ngo.requests.write:${selected.org_account_id}`)
    if (canManageNgoSeats(context))
      current.push(`ngo.seats.manage:${selected.org_account_id}`)
  }
  return {
    current,
    selection:
      role === 'admin'
        ? 'admin_requires_requested_scope'
        : tied
          ? 'ambiguous_latest_active_seat'
          : selected
            ? 'latest_active_seat'
            : 'no_active_seat',
    grants: seats.map((seat) => ({
      source: 'ngo_seats',
      sourceId: seat.id,
      scopeType: 'organization',
      scopeId: seat.org_account_id,
      sourceRole: seat.seat_role,
      status: seat.status,
      acceptedAt: iso(seat.accepted_at),
      selectedByCurrentResolver: selected?.id === seat.id && !tied,
      disposition:
        seat.status !== 'active'
          ? 'inactive_seat'
          : !['owner', 'representative', 'viewer', 'affiliate'].includes(
                seat.seat_role,
              )
            ? 'unmapped_role'
            : seat.seat_role === 'affiliate'
              ? 'affiliation_without_portal_access'
              : 'missing_delegation_validity_and_provenance',
    })),
  }
}
