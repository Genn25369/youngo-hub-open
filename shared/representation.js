import { OPERATIONAL_TEAMS, WORKING_GROUPS } from './workingGroups.js'

export const ROLE_KINDS = [
  ['contact_point', 'Working Group Contact Point'],
  ['liaison', 'Operational Team Liaison'],
  ['coordinator', 'Coordinator'],
  ['council_representative', 'Council representative'],
  ['gct_member', 'GCT Member'],
]

export const ROLE_KIND_VALUES = ROLE_KINDS.map(([value]) => value)

export const ORIGINS = [
  ['selection', 'I was chosen in a selection'],
  ['legacy_2026', 'I am on the 2026 list of role holders'],
  ['body_request', 'The team or group asked me to take this role'],
]

export const ORIGIN_VALUES = ORIGINS.map(([value]) => value)

export const GCT_DESKS = [
  { slug: 'membership', label: 'GCT · Membership' },
  { slug: 'partnerships', label: 'GCT · Partnerships' },
  { slug: 'gct_finance', label: 'GCT · Finance' },
  { slug: 'coordination_support', label: 'GCT · Coordination Support' },
  { slug: 'internal_management', label: 'GCT · Internal Management' },
]

export const SELECTION_STATUSES = [
  'announced',
  'open',
  'closed',
  'decided',
  'withdrawn',
]

export const ACTION_STATUSES = ['open', 'in_progress', 'done', 'dropped']

const NEXT_STATUS = {
  announced: ['open', 'withdrawn'],
  open: ['closed', 'withdrawn'],
  closed: ['decided', 'withdrawn'],
  decided: [],
  withdrawn: [],
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function roleKindLabel(kind) {
  return ROLE_KINDS.find(([value]) => value === kind)?.[1] || kind
}

export function isUuid(value) {
  return UUID_RE.test(String(value || ''))
}

export function cleanText(value, max) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

export function httpUrl(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  try {
    const url = new URL(text)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.toString().slice(0, 500)
  } catch {
    return null
  }
}

// Operational teams that the role form offers in its dropdown. The slug is the
// team's `slug` when it has one, otherwise its `key`.
export const OPERATIONAL_ROLE_TEAMS = OPERATIONAL_TEAMS.map((team) => ({
  slug: team.slug || team.key,
  label: team.name,
}))

function sameName(a, b) {
  return (
    cleanText(a, 80).toLocaleLowerCase('en') ===
    cleanText(b, 80).toLocaleLowerCase('en')
  )
}

export function knownOperationalTeam(bodyLabel) {
  return (
    OPERATIONAL_ROLE_TEAMS.find((team) => sameName(team.label, bodyLabel)) ||
    null
  )
}

export function slugifyTeamName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
}

export { sameName as sameTeamName }

// Pick the slug for a liaison team from the teams that already have liaison
// roles: the oldest existing team whose name matches, ignoring letter case.
export function existingLiaisonSlug(bodyLabel, existingTeams = []) {
  const match = existingTeams.find(
    (team) =>
      sameName(team.bodyLabel ?? team.body_label, bodyLabel) &&
      /^[a-z0-9-]{2,40}$/.test(String(team.bodySlug ?? team.body_slug ?? '')),
  )
  return match ? (match.bodySlug ?? match.body_slug) : null
}

export function resolveBody(kind, bodySlug, bodyLabel) {
  const slug = String(bodySlug || '')
    .trim()
    .toLowerCase()
  if (kind === 'liaison' && !slug) {
    // No slug typed: use the known team's slug, otherwise derive one from the
    // team name. The server may later swap a derived slug for one an existing
    // liaison team already uses (see reuseExistingLiaisonSlug).
    const label = cleanText(bodyLabel, 80)
    if (label.length < 2) return null
    const known = knownOperationalTeam(label)
    const derived = known ? known.slug : slugifyTeamName(label)
    if (!/^[a-z0-9-]{2,40}$/.test(derived)) return null
    return { slug: derived, label: known ? known.label : label }
  }
  if (kind === 'contact_point') {
    const group = WORKING_GROUPS.find((item) => item.slug === slug)
    return group ? { slug: group.slug, label: group.name } : null
  }
  if (kind === 'gct_member') {
    const desk = GCT_DESKS.find((item) => item.slug === slug)
    return desk ? { slug: desk.slug, label: desk.label } : null
  }
  if (kind === 'council_representative') {
    return slug === 'council' ? { slug: 'council', label: 'Council' } : null
  }
  if (kind === 'coordinator') {
    return slug === 'coordination'
      ? { slug: 'coordination', label: 'Coordination' }
      : null
  }
  if (kind === 'liaison') {
    const label = cleanText(bodyLabel, 80)
    if (!/^[a-z0-9-]{2,40}$/.test(slug) || label.length < 2) return null
    return { slug, label }
  }
  return null
}

export function validateRoleInput(input = {}) {
  const fields = {}
  const kind = String(input.kind || '')
  if (!ROLE_KIND_VALUES.includes(kind)) fields.kind = 'Choose a type of role.'
  let title = cleanText(input.title, 120)
  const origin = String(input.origin || '')
  if (!ORIGIN_VALUES.includes(origin))
    fields.origin = 'Say how this role came about.'
  const body = kind ? resolveBody(kind, input.bodySlug, input.bodyLabel) : null
  if (kind && !fields.kind && !body)
    fields.bodySlug = 'Choose the team or group for this role.'
  if (!title && body && !fields.kind) {
    // Left blank on the role form: name the role from its type and team.
    title = cleanText(`${roleKindLabel(kind)} · ${body.label}`, 120)
  }
  if (title.length < 3) fields.title = 'Write the role title in your own words.'
  const note = cleanText(input.originNote, 500)
  let evidenceUrl = ''
  if (input.evidenceUrl) {
    evidenceUrl = httpUrl(input.evidenceUrl)
    if (evidenceUrl == null)
      fields.evidenceUrl =
        'Paste a web link that starts with http:// or https://.'
  }
  return {
    ok: Object.keys(fields).length === 0,
    fields,
    value: body
      ? {
          kind,
          title,
          origin,
          originNote: note,
          evidenceUrl: evidenceUrl || '',
          bodySlug: body.slug,
          bodyLabel: body.label,
        }
      : null,
  }
}

export function canAdminister(account, confirmedRoles = []) {
  if (!account) return false
  if (account.role === 'admin' || account.role === 'focal_point') return true
  return confirmedRoles.some(
    (role) => role.kind === 'gct_member' && role.status === 'confirmed',
  )
}

export function canConfirmClaim(actor, claim, confirmedRoles = []) {
  if (!actor || !claim) return false
  if (String(actor.id) === String(claim.accountId)) return false
  if (!['claimed', 'returned'].includes(claim.status)) return false
  return canAdminister(actor, confirmedRoles)
}

export function canRecordOutcome(
  actorId,
  applicantIds = [],
  appointedIds = [],
) {
  const id = String(actorId || '')
  if (!id) return false
  const blocked = new Set(
    [...applicantIds, ...appointedIds].map((item) => String(item)),
  )
  return !blocked.has(id)
}

export function canFileMeeting(account, confirmedRoles, bodySlug) {
  if (!account) return false
  if (account.role === 'admin' || account.role === 'focal_point') return true
  const slug = String(bodySlug || '')
  const confirmed = confirmedRoles.filter((role) => role.status === 'confirmed')
  if (slug === 'plenary') {
    return confirmed.some((role) => role.kind === 'gct_member')
  }
  return confirmed.some((role) => role.bodySlug === slug)
}

export function canUpdateAction(account, confirmedRoles, action) {
  if (!account || !action) return false
  if (String(action.ownerAccountId || '') === String(account.id)) return true
  return canFileMeeting(account, confirmedRoles, action.bodySlug)
}

export function nextSelectionStatus(from, to) {
  return (NEXT_STATUS[from] || []).includes(to)
}

export function validateSelectionInput(input = {}) {
  const fields = {}
  const roleKind = String(input.roleKind || input.kind || '')
  if (!ROLE_KIND_VALUES.includes(roleKind))
    fields.roleKind = 'Choose a role kind.'
  const roleTitle = cleanText(input.roleTitle || input.title, 120)
  if (roleTitle.length < 3) fields.roleTitle = 'Name the role being selected.'
  const body = resolveBody(roleKind, input.bodySlug, input.bodyLabel)
  if (roleKind && !fields.roleKind && !body) {
    fields.bodySlug = 'Choose the body for this selection.'
  }
  const eligibility = cleanText(input.eligibility, 800)
  if (eligibility.length < 20) {
    fields.eligibility = 'Write who is eligible, in at least a sentence.'
  }
  let applyUrl = ''
  if (input.applyUrl) {
    applyUrl = httpUrl(input.applyUrl)
    if (applyUrl == null) fields.applyUrl = 'Use an http(s) application link.'
  }
  return {
    ok: Object.keys(fields).length === 0,
    fields,
    value: body
      ? {
          roleKind,
          roleTitle,
          bodySlug: body.slug,
          bodyLabel: body.label,
          eligibility,
          applyUrl,
          opensOn: input.opensOn || null,
          closesOn: input.closesOn || null,
        }
      : null,
  }
}

export function validateDecision(input = {}) {
  const fields = {}
  const declaredCount = Number(input.declaredCount)
  const appointedEmails = [
    ...new Set(
      (Array.isArray(input.appointedEmails) ? input.appointedEmails : [])
        .map((item) =>
          String(item || '')
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean),
    ),
  ]
  if (
    !Number.isInteger(declaredCount) ||
    declaredCount < appointedEmails.length
  ) {
    fields.declaredCount =
      'The applicant count includes everyone who applied, including people who were appointed.'
  }
  const rationale = cleanText(input.rationale, 1200)
  if (rationale.length < 20) {
    fields.rationale = 'Write the rationale against the published criteria.'
  }
  const report = String(input.report || '')
    .trim()
    .slice(0, 8000)
  if (report.length < 40) {
    fields.report =
      'Write the selection report so a reader can follow the round.'
  }
  return {
    ok: Object.keys(fields).length === 0,
    fields,
    value: {
      declaredCount,
      appointedEmails,
      rationale,
      report,
      conflictNote: cleanText(input.conflictNote, 500),
    },
  }
}

export function slugify(value) {
  const base = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
  return base || 'selection'
}

export function toPublicRound(round) {
  const decided = round.status === 'decided'
  return {
    slug: round.slug,
    roleTitle: round.roleTitle,
    roleKind: round.roleKind,
    bodyLabel: round.bodyLabel,
    bodySlug: round.bodySlug,
    status: round.status,
    eligibility: round.eligibility,
    applyUrl: round.applyUrl || '',
    opensOn: round.opensOn || null,
    closesOn: round.closesOn || null,
    applicantCount:
      round.status === 'announced' || round.status === 'open'
        ? null
        : (round.applicantCount ?? null),
    rationale: decided ? round.rationale || '' : '',
    recorderName:
      decided || round.status === 'withdrawn' ? round.recorderName || '' : '',
    report: decided ? round.report || '' : '',
    conflictNote: decided ? round.conflictNote || '' : '',
    withdrawReason:
      round.status === 'withdrawn' ? round.withdrawReason || '' : '',
    appointed: decided
      ? (round.appointed || []).map((item) => ({
          title: item.title,
          holderName: item.holderName,
        }))
      : [],
  }
}

export function toPublicPortal({
  standingNote = '',
  roles = [],
  rounds = [],
  actions = [],
}) {
  return {
    standingNote: String(standingNote || ''),
    current: roles
      .filter((role) => role.status === 'confirmed')
      .map((role) => ({
        id: role.id,
        title: role.title,
        kind: role.kind,
        bodyLabel: role.bodyLabel,
        bodySlug: role.bodySlug,
        holderName: role.holderName,
        since: role.confirmedAt || null,
        until: role.endedAt || null,
        roundSlug: role.roundSlug || '',
      })),
    rounds: rounds.filter((round) => round.published).map(toPublicRound),
    actions: actions
      .filter((action) => action.meetingVisibility === 'public')
      .map((action) => ({
        id: action.id,
        title: action.title,
        status: action.status,
        dueOn: action.dueOn || null,
        ownerName: action.ownerName || '',
        meetingTitle: action.meetingTitle,
        bodyLabel: action.bodyLabel,
      })),
  }
}
