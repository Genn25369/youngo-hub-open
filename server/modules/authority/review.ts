import { createHash } from 'node:crypto'
import type { compareAuthority } from './shadow.ts'

export const AUTHORITY_REVIEW_SCHEMA = 'authority-review-v2'
const digest = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')
type ShadowReport = ReturnType<typeof compareAuthority>
type ReviewItem = {
  id: string
  kind: 'gain' | 'loss' | 'grant' | 'blocker' | 'coverage'
  source: string
  subject: string
  context: string
  allowedDecisions: readonly string[]
}
function allowedDecisions(kind: ReviewItem['kind']) {
  return kind === 'blocker' || kind === 'coverage'
    ? ['acknowledged_unresolved']
    : ['retain_current', 'accept_proposed', 'needs_evidence']
}
export function createAuthorityReviewPacket(report: ShadowReport) {
  const items: ReviewItem[] = []
  const itemIds = new Set<string>()
  const add = (
    kind: ReviewItem['kind'],
    subject: string,
    context: string,
    source = kind === 'grant' ? 'account_assignments' : kind,
  ) => {
    const id = digest([report.accountId, kind, source, subject])
    if (itemIds.has(id))
      throw new Error('Duplicate source item in authority review packet.')
    itemIds.add(id)
    items.push({
      id,
      kind,
      source,
      subject,
      context,
      allowedDecisions: allowedDecisions(kind),
    })
  }
  report.gained.forEach((cap) =>
    add(
      'gain',
      cap,
      'Proposed capability gain; governing mandate must be checked.',
    ),
  )
  report.lost.forEach((cap) =>
    add(
      'loss',
      cap,
      'Proposed capability loss; legacy reliance and replacement scope must be checked.',
    ),
  )
  report.grants.forEach((grant) =>
    add(
      'grant',
      grant.sourceId,
      JSON.stringify({
        disposition: grant.disposition,
        issues: grant.issues,
        scopeType: grant.scopeType,
        scopeId: grant.scopeId,
        sourceRole: grant.sourceRole,
        mappedRole: grant.mappedRole,
        status: grant.status,
        startsAt: grant.startsAt,
        endsAt: grant.endsAt,
        evidencePresent: grant.evidencePresent,
        appointingActorPresent: grant.appointingActorPresent,
        sourceUpdatedAt: grant.sourceUpdatedAt,
        scopeReference: grant.scopeReference,
      }),
    ),
  )
  add(
    'grant',
    'membership:eligibility',
    JSON.stringify(report.membershipEligibility),
    'membership',
  )
  report.organizationSeats.forEach((grant) =>
    add(
      'grant',
      `ngo_seats:${grant.sourceId}`,
      JSON.stringify({
        disposition: grant.disposition,
        scopeType: grant.scopeType,
        scopeId: grant.scopeId,
        sourceRole: grant.sourceRole,
        status: grant.status,
        acceptedAt: grant.acceptedAt,
        selectedByCurrentResolver: grant.selectedByCurrentResolver,
        selection: report.organizationSelection,
      }),
      'ngo_seats',
    ),
  )
  if (report.connector.coverage === 'loaded')
    add(
      'grant',
      'connector:eligibility',
      JSON.stringify(report.connector),
      'connector',
    )
  const coverageGaps = [
    ...(report.connector.coverage !== 'loaded'
      ? ['connector_source_not_loaded']
      : []),
    ...(report.organizationCoverage !== 'loaded'
      ? ['organization_seats_not_loaded']
      : []),
    ...(report.fingerprintCoverage !== 'complete'
      ? ['source_fingerprints_incomplete']
      : []),
  ]
  coverageGaps.forEach((gap) =>
    add(
      'coverage',
      gap,
      'Source coverage is incomplete; acknowledgement does not supply missing evidence.',
    ),
  )
  report.blockers.forEach((blocker) =>
    add(
      'blocker',
      blocker,
      'Unresolved release gate; acknowledgement does not resolve it.',
    ),
  )
  items.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const binding = {
    schemaVersion: AUTHORITY_REVIEW_SCHEMA,
    policyVersion: report.policyVersion,
    accountId: report.accountId,
    snapshotId: report.snapshotId,
    fingerprintCoverage: report.fingerprintCoverage,
    membershipEligibility: report.membershipEligibility,
    current: report.current,
    proposed: report.proposed,
    items,
  }
  return {
    ...binding,
    packetId: digest(binding),
    evaluatedAt: report.evaluatedAt,
    authoritative: false as const,
    cutoverSupported: false as const,
    verificationCaveat:
      'Diagnostic source facts require independent verification of governing policy, mandate evidence and reviewer authority; no decision in this packet changes permissions.',
    reviewTemplate: {
      schemaVersion: AUTHORITY_REVIEW_SCHEMA,
      packetId: digest(binding),
      reviewerReference: '',
      decisions: items.map((item) => ({
        itemId: item.id,
        decision: 'pending',
        rationale: '',
        evidenceReferences: [] as string[],
      })),
    },
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
function boundedText(value: unknown, max: number) {
  return (
    typeof value === 'string' && value.trim().length > 0 && value.length <= max
  )
}
// A file is a review record, not proof of the reviewer's identity or authority.
// Even a fresh, fully documented file cannot authorize or apply a permission.
export function checkAuthorityReview(
  value: unknown,
  packet: ReturnType<typeof createAuthorityReviewPacket>,
) {
  const issues: string[] = []
  const base = {
    authoritative: false as const,
    cutoverSupported: false as const,
    authorizationVerified: false as const,
  }
  if (!object(value))
    return { ...base, status: 'invalid', issues: ['review_must_be_an_object'] }
  if (value.schemaVersion !== AUTHORITY_REVIEW_SCHEMA)
    issues.push('unsupported_review_schema')
  if (value.packetId !== packet.packetId)
    return {
      ...base,
      status: 'stale',
      issues: [
        ...issues,
        'packet_does_not_match_current_source_and_evaluation',
      ],
    }
  if (packet.fingerprintCoverage !== 'complete')
    issues.push('source_fingerprints_incomplete')
  if (!boundedText(value.reviewerReference, 300))
    issues.push('reviewer_reference_required')
  if (!Array.isArray(value.decisions))
    return {
      ...base,
      status: 'invalid',
      issues: [...issues, 'decisions_must_be_an_array'],
    }
  const items = new Map(packet.items.map((item) => [item.id, item]))
  const seen = new Set<string>()
  const unresolvedEvidence = new Set<string>()
  for (const entry of value.decisions) {
    if (
      !object(entry) ||
      typeof entry.itemId !== 'string' ||
      !items.has(entry.itemId)
    ) {
      issues.push('unknown_review_item')
      continue
    }
    if (seen.has(entry.itemId)) {
      issues.push('duplicate_review_item')
      continue
    }
    seen.add(entry.itemId)
    if (entry.decision === 'needs_evidence')
      unresolvedEvidence.add(entry.itemId)
    // Derive choices from the canonical kind rather than trusting file metadata.
    const choices = allowedDecisions(items.get(entry.itemId)!.kind)
    if (typeof entry.decision !== 'string' || !choices.includes(entry.decision))
      issues.push(`decision_required:${entry.itemId}`)
    if (!boundedText(entry.rationale, 3000))
      issues.push(`rationale_required:${entry.itemId}`)
    if (
      !Array.isArray(entry.evidenceReferences) ||
      entry.evidenceReferences.length < 1 ||
      entry.evidenceReferences.length > 20 ||
      !entry.evidenceReferences.every((ref) => boundedText(ref, 500))
    )
      issues.push(`evidence_references_required:${entry.itemId}`)
  }
  for (const id of items.keys())
    if (!seen.has(id)) issues.push(`missing_review_item:${id}`)
  return {
    ...base,
    status: issues.length ? 'incomplete' : 'recorded',
    issues: [...new Set(issues)],
    unresolvedBlockers: packet.items
      .filter((item) => item.kind === 'blocker')
      .map((item) => item.subject),
    unresolvedCoverage: packet.items
      .filter((item) => item.kind === 'coverage')
      .map((item) => item.subject),
    unresolvedEvidence: [...unresolvedEvidence].sort(),
  }
}
