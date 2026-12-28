import { createHash } from 'node:crypto'
import { createAuthorityReviewPacket } from './review.ts'
import type { compareAuthority } from './shadow.ts'

type Report = ReturnType<typeof compareAuthority>
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

// A cross-account agenda, not a bulk approval or permission cutover command.
export function createAuthorityReviewBundle(reports: readonly Report[]) {
  const accounts = [...reports].sort((a, b) => order(a.accountId, b.accountId))
  if (new Set(accounts.map((row) => row.accountId)).size !== accounts.length)
    throw new Error('Duplicate account in review bundle.')
  if (new Set(accounts.map((row) => row.policyVersion)).size > 1)
    throw new Error('Mixed policy versions in review bundle.')
  const packets = accounts.map(createAuthorityReviewPacket)
  const issues = new Map<
    string,
    {
      kind: string
      subject: string
      accountIds: Set<string>
      occurrences: number
      reviewReferences: {
        accountId: string
        packetId: string
        itemId: string
        source: string
        subject: string
      }[]
    }
  >()
  const add = (
    kind: string,
    subject: string,
    packet: ReturnType<typeof createAuthorityReviewPacket>,
    reviewItem: (typeof packet.items)[number],
  ) => {
    const key = JSON.stringify([kind, subject])
    const item = issues.get(key) || {
      kind,
      subject,
      accountIds: new Set<string>(),
      occurrences: 0,
      reviewReferences: [],
    }
    item.accountIds.add(packet.accountId)
    item.occurrences += 1
    item.reviewReferences.push({
      accountId: packet.accountId,
      packetId: packet.packetId,
      itemId: reviewItem.id,
      source: reviewItem.source,
      subject: reviewItem.subject,
    })
    issues.set(key, item)
  }
  for (const [index, report] of accounts.entries()) {
    const packet = packets[index]
    const find = (kind: string, source: string, subject: string) => {
      const item = packet.items.find(
        (item) =>
          item.kind === kind &&
          item.source === source &&
          item.subject === subject,
      )
      if (!item) throw new Error('Missing authority review agenda reference.')
      return item
    }
    report.membershipEligibility.issues.forEach((issue) =>
      add(
        'membership_issue',
        issue,
        packet,
        find('grant', 'membership', 'membership:eligibility'),
      ),
    )
    report.gained.forEach((cap) =>
      add('gain', cap, packet, find('gain', 'gain', cap)),
    )
    report.lost.forEach((cap) =>
      add('loss', cap, packet, find('loss', 'loss', cap)),
    )
    report.grants
      .filter((grant) => grant.disposition !== 'candidate')
      .forEach((grant) =>
        add(
          'assignment_issue',
          grant.disposition,
          packet,
          find('grant', 'account_assignments', grant.sourceId),
        ),
      )
    report.grants.forEach((grant) =>
      grant.issues.forEach((issue) =>
        add(
          'assignment_detail',
          issue,
          packet,
          find('grant', 'account_assignments', grant.sourceId),
        ),
      ),
    )
    report.organizationSeats.forEach((seat) =>
      add(
        'organization_seat',
        seat.disposition,
        packet,
        find('grant', 'ngo_seats', `ngo_seats:${seat.sourceId}`),
      ),
    )
    report.blockers.forEach((blocker) =>
      add('release_gate', blocker, packet, find('blocker', 'blocker', blocker)),
    )
    if (report.connector.coverage !== 'loaded')
      add(
        'coverage_gap',
        'connector_source_not_loaded',
        packet,
        find('coverage', 'coverage', 'connector_source_not_loaded'),
      )
    if (report.organizationCoverage !== 'loaded')
      add(
        'coverage_gap',
        'organization_seats_not_loaded',
        packet,
        find('coverage', 'coverage', 'organization_seats_not_loaded'),
      )
    if (report.fingerprintCoverage !== 'complete')
      add(
        'coverage_gap',
        'source_fingerprints_incomplete',
        packet,
        find('coverage', 'coverage', 'source_fingerprints_incomplete'),
      )
  }
  const agenda = [...issues.values()]
    .map((item) => ({
      ...item,
      accountIds: [...item.accountIds].sort(order),
      reviewReferences: item.reviewReferences.sort((a, b) =>
        order(JSON.stringify(a), JSON.stringify(b)),
      ),
    }))
    .sort((a, b) =>
      order(
        JSON.stringify([a.kind, a.subject]),
        JSON.stringify([b.kind, b.subject]),
      ),
    )
  const binding = {
    schemaVersion: 'authority-review-bundle-v2',
    accounts: packets.map((packet) => ({
      accountId: packet.accountId,
      packetId: packet.packetId,
      policyVersion: packet.policyVersion,
    })),
    agenda,
    inventoryGaps: [
      'fixture_wg_progress_and_role_fallbacks',
      'route_specific_direct_role_checks',
      'ngo_delegation_and_substitute_mandates',
      'connector_credential_lifecycle_not_inspected',
      'technical_recovery_applier_not_implemented',
    ],
  }
  return {
    ...binding,
    bundleId: createHash('sha256')
      .update(JSON.stringify(binding))
      .digest('hex'),
    authoritative: false as const,
    cutoverSupported: false as const,
    reviewStatus: 'unreviewed' as const,
    summary: {
      accounts: accounts.length,
      accountsWithDifferences: accounts.filter(
        (row) => row.gained.length || row.lost.length,
      ).length,
      reviewItems: packets.reduce((n, packet) => n + packet.items.length, 0),
      agendaItems: agenda.length,
    },
  }
}
