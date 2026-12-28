/**
 * Whether the Membership Team has reviewed an organisation. Passing the course
 * gives an organisation Hub access without anyone checking who it is, so its
 * own claims (such as UNFCCC admission) are shown as facts only after review.
 */
export function organisationReviewed(row) {
  return ['active', 'renewal_due'].includes(
    row?.membership_status ?? row?.membershipStatus,
  )
}
