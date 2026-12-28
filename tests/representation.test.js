import test from 'node:test'
import assert from 'node:assert/strict'
import { KNOWN_TOOLS, toolsFor } from '../server/lib/agentGateway.js'
import { decideConnector } from '../server/lib/agentKeys.js'
import {
  canConfirmClaim,
  canFileMeeting,
  canRecordOutcome,
  GCT_DESKS,
  toPublicPortal,
  validateDecision,
  validateRoleInput,
} from '../shared/representation.js'
import { WORKING_GROUPS } from '../shared/workingGroups.js'

const actor = { id: '11111111-1111-4111-8111-111111111111', role: 'member' }
const gct = {
  id: '22222222-2222-4222-8222-222222222222',
  kind: 'gct_member',
  status: 'confirmed',
  bodySlug: 'membership',
}

test('a role claim needs a known kind, a title, and a real body', () => {
  const missing = validateRoleInput({ kind: 'invented', title: 'Helper' })
  assert.equal(missing.ok, false)
  const contact = validateRoleInput({
    kind: 'contact_point',
    title: 'Contact Point, Energy',
    origin: 'selection',
    bodySlug: 'energy',
  })
  assert.equal(contact.ok, true)
  assert.equal(contact.value.bodyLabel, 'Energy')
  const gctClaim = validateRoleInput({
    kind: 'gct_member',
    title: 'GCT, Membership',
    origin: 'legacy_2026',
    bodySlug: 'membership',
  })
  assert.equal(gctClaim.ok, true)
  assert.equal(gctClaim.value.bodyLabel, 'GCT · Membership')
})

test('GCT teams are Membership, Partnerships, Finance, Coordination Support, and Internal Management', () => {
  assert.deepEqual(
    GCT_DESKS.map((item) => [item.slug, item.label]),
    [
      ['membership', 'GCT · Membership'],
      ['partnerships', 'GCT · Partnerships'],
      ['gct_finance', 'GCT · Finance'],
      ['coordination_support', 'GCT · Coordination Support'],
      ['internal_management', 'GCT · Internal Management'],
    ],
  )
  for (const bodySlug of [
    'membership',
    'partnerships',
    'gct_finance',
    'coordination_support',
    'internal_management',
  ]) {
    const result = validateRoleInput({
      kind: 'gct_member',
      title: 'GCT member',
      origin: 'legacy_2026',
      bodySlug,
    })
    assert.equal(result.ok, true, bodySlug)
    assert.equal(result.value.bodySlug, bodySlug)
  }
  for (const bodySlug of ['selections', 'coordination']) {
    const result = validateRoleInput({
      kind: 'gct_member',
      title: 'GCT member',
      origin: 'legacy_2026',
      bodySlug,
    })
    assert.equal(result.ok, false, bodySlug)
    assert.equal(
      result.fields.bodySlug,
      'Choose the team or group for this role.',
    )
  }
})

test('role form validation speaks in plain language', () => {
  const missing = validateRoleInput({
    kind: 'gct_member',
    title: 'GCT, Membership',
    origin: 'legacy_2026',
    bodySlug: 'membership',
    evidenceUrl: 'not-a-link',
  })
  assert.equal(missing.ok, false)
  assert.equal(
    missing.fields.evidenceUrl,
    'Paste a web link that starts with http:// or https://.',
  )
  const kind = validateRoleInput({ title: 'Helper' })
  assert.equal(kind.fields.kind, 'Choose a type of role.')
  const body = validateRoleInput({
    kind: 'gct_member',
    title: 'GCT, Membership',
    origin: 'selection',
  })
  assert.equal(body.fields.bodySlug, 'Choose the team or group for this role.')
})

test('nobody confirms their own role claim', () => {
  const claim = { accountId: actor.id, status: 'claimed' }
  assert.equal(canConfirmClaim(actor, claim, [gct]), false)
  assert.equal(
    canConfirmClaim({ id: gct.id, role: 'member' }, claim, [gct]),
    true,
  )
  assert.equal(
    canConfirmClaim({ id: gct.id, role: 'member' }, claim, []),
    false,
  )
})

test('an applicant cannot record the outcome of that round', () => {
  assert.equal(canRecordOutcome(actor.id, [actor.id], []), false)
  assert.equal(canRecordOutcome(actor.id, [], [actor.id]), false)
  assert.equal(canRecordOutcome(gct.id, [actor.id], []), true)
})

test('plenary meetings are filed by a confirmed GCT member', () => {
  assert.equal(
    canFileMeeting({ id: actor.id, role: 'member' }, [gct], 'plenary'),
    true,
  )
  assert.equal(
    canFileMeeting({ id: actor.id, role: 'member' }, [], 'plenary'),
    false,
  )
  assert.equal(
    canFileMeeting({ id: actor.id, role: 'member' }, [gct], 'energy'),
    false,
  )
})

test('the public portal keeps unselected applicants off the page', () => {
  const portal = toPublicPortal({
    standingNote: 'Current picture.',
    roles: [
      {
        id: 'role-1',
        status: 'confirmed',
        title: 'Contact Point, Energy',
        kind: 'contact_point',
        bodyLabel: 'Energy',
        bodySlug: 'energy',
        holderName: 'Appointed Person',
        confirmedAt: '2026-11-01',
        roundSlug: 'energy-cp',
      },
      {
        id: 'role-2',
        status: 'claimed',
        title: 'Hidden claim',
        holderName: 'Rejected Applicant',
      },
    ],
    rounds: [
      {
        slug: 'energy-cp',
        published: true,
        status: 'decided',
        roleTitle: 'Contact Point, Energy',
        roleKind: 'contact_point',
        bodyLabel: 'Energy',
        bodySlug: 'energy',
        eligibility: 'Constituency work members of the group.',
        applicantCount: 8,
        rationale: 'The criteria in the selection guidelines were applied.',
        report: 'Eight people applied. One person was appointed.',
        recorderName: 'GCT Recorder',
        appointed: [
          { title: 'Contact Point, Energy', holderName: 'Appointed Person' },
        ],
        applicants: [{ displayName: 'Rejected Applicant' }],
      },
    ],
    actions: [],
  })
  const encoded = JSON.stringify(portal)
  assert.equal(encoded.includes('Rejected Applicant'), false)
  assert.equal(encoded.includes('applicants'), false)
  assert.equal(encoded.includes('Appointed Person'), true)
  assert.equal(portal.rounds[0].applicantCount, 8)
  assert.equal(portal.current.length, 1)
})

test('a decision needs a count, a rationale, and a report', () => {
  const thin = validateDecision({
    declaredCount: 1,
    appointedEmails: ['one@example.org'],
    rationale: 'short',
    report: 'short',
  })
  assert.equal(thin.ok, false)
  const ready = validateDecision({
    declaredCount: 4,
    appointedEmails: ['one@example.org'],
    rationale: 'The published criteria were applied to the applications.',
    report:
      'Four people applied. The report records the timeline and the outcome.',
  })
  assert.equal(ready.ok, true)
})

test('a verified member key can file drafts and cannot read mandate gaps', () => {
  const decision = decideConnector({
    id: '33333333-3333-4333-8333-333333333333',
    email: 'member@example.org',
    role: 'member',
    entity_type: 'individual',
    hub_access_status: 'active',
    membership_status: 'active',
    member_status: 'verified',
    age_band: '18_35',
  })
  assert.equal(decision.ok, true)
  assert.equal(decision.connectorRole, 'member')
  const tools = toolsFor(decision)
  assert.equal(tools.includes('propose_role_claim'), true)
  assert.equal(tools.includes('propose_meeting'), true)
  assert.equal(tools.includes('propose_selection'), true)
  assert.equal(tools.includes('mandate_gaps'), false)
  assert.equal(tools.includes('list_wg_joiners'), false)
  assert.equal(KNOWN_TOOLS.has('confirm_role'), false)
  assert.equal(KNOWN_TOOLS.has('publish_selection'), false)
})

test('an under-18 account cannot mint a member key', () => {
  const decision = decideConnector({
    id: '44444444-4444-4444-8444-444444444444',
    email: 'youth@example.org',
    role: 'member',
    entity_type: 'individual',
    hub_access_status: 'active',
    membership_status: 'active',
    member_status: 'verified',
    age_band: 'under_18',
  })
  assert.equal(decision.ok, false)
  assert.equal(decision.gate, 'membership_blocked')
})

test('GCT desk slugs never collide with working group slugs', () => {
  const wgSlugs = new Set(WORKING_GROUPS.map((group) => group.slug))
  for (const desk of GCT_DESKS) {
    assert.equal(wgSlugs.has(desk.slug), false, desk.slug)
  }
})

test('a blank role title is filled in from the role type and team', () => {
  const contact = validateRoleInput({
    kind: 'contact_point',
    origin: 'selection',
    bodySlug: 'energy',
  })
  assert.equal(contact.ok, true)
  assert.equal(contact.value.title, 'Working Group Contact Point · Energy')

  const explicit = validateRoleInput({
    kind: 'contact_point',
    title: 'Contact Point, Energy',
    origin: 'selection',
    bodySlug: 'energy',
  })
  assert.equal(explicit.value.title, 'Contact Point, Energy')

  const tooShort = validateRoleInput({
    kind: 'contact_point',
    title: 'ab',
    origin: 'selection',
    bodySlug: 'energy',
  })
  assert.equal(tooShort.ok, false)

  const longTeam = 'x'.repeat(80)
  const long = validateRoleInput({
    kind: 'liaison',
    origin: 'body_request',
    bodyLabel: longTeam,
  })
  assert.equal(long.ok, true)
  assert.ok(long.value.title.length <= 120)
})

test('a liaison who picks a known operational team gets its slug', () => {
  const picked = validateRoleInput({
    kind: 'liaison',
    origin: 'legacy_2026',
    bodySlug: 'policy-team',
    bodyLabel: 'Policy Team',
  })
  assert.equal(picked.ok, true)
  assert.equal(picked.value.bodySlug, 'policy-team')
  assert.equal(picked.value.title, 'Operational Team Liaison · Policy Team')

  // Team name typed as "Other" but matching a known team, any letter case.
  const typed = validateRoleInput({
    kind: 'liaison',
    origin: 'legacy_2026',
    bodyLabel: '  policy team ',
  })
  assert.equal(typed.ok, true)
  assert.equal(typed.value.bodySlug, 'policy-team')
  assert.equal(typed.value.bodyLabel, 'Policy Team')
})

test('a liaison for another team gets a slug made from the team name', () => {
  const other = validateRoleInput({
    kind: 'liaison',
    origin: 'body_request',
    bodyLabel: 'Équipe Finance & Ops',
  })
  assert.equal(other.ok, true)
  assert.equal(other.value.bodySlug, 'equipe-finance-ops')

  const noTeam = validateRoleInput({
    kind: 'liaison',
    origin: 'body_request',
  })
  assert.equal(noTeam.ok, false)
  assert.equal(
    noTeam.fields.bodySlug,
    'Choose the team or group for this role.',
  )
})

test('an "Other" liaison team reuses an existing team slug, ignoring letter case', async () => {
  const { existingLiaisonSlug } = await import('../shared/representation.js')
  const existing = [
    { body_slug: 'finance-ops', body_label: 'Finance & Ops Team' },
    { body_slug: 'logistics', body_label: 'Logistics Team' },
  ]
  assert.equal(
    existingLiaisonSlug('finance & ops team', existing),
    'finance-ops',
  )
  assert.equal(existingLiaisonSlug('  LOGISTICS TEAM ', existing), 'logistics')
  assert.equal(existingLiaisonSlug('Welcome Team', existing), null)
})
