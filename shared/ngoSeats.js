/**
 * Seat roles that open an organisation's portal, strongest first. An
 * 'affiliate' seat only records that someone belongs to the organisation: it
 * never grants access to the portal, its requests or its other seats.
 */
export const PORTAL_SEAT_ROLES = ['owner', 'representative', 'viewer']

const seatRoleOf = (seat) => seat.seat_role ?? seat.seatRole
const acceptedAt = (seat) => String(seat.accepted_at || seat.acceptedAt || '')

/** One person's active portal seats, strongest role first, then newest. */
export function portalSeats(seats, accountId) {
  return seats
    .filter(
      (seat) =>
        (seat.member_account_id ?? seat.memberAccountId) === accountId &&
        seat.status === 'active' &&
        PORTAL_SEAT_ROLES.includes(seatRoleOf(seat)),
    )
    .sort(
      (a, b) =>
        PORTAL_SEAT_ROLES.indexOf(seatRoleOf(a)) -
          PORTAL_SEAT_ROLES.indexOf(seatRoleOf(b)) ||
        acceptedAt(b).localeCompare(acceptedAt(a)),
    )
}
