// YOUNGO 2027 consultation: shared constants, validation and the one
// attribution rule. Pure functions only, so the browser, the server and the
// tests use the same definitions.
import { REGIONS } from './registration.js'
import { WORKING_GROUPS, WORKING_GROUP_SLUGS } from './workingGroups.js'

export const YOUNGO_2027_SLUG = 'youngo-2027'
export const YOUNGO_2027_PATH = '/2027'
export const YOUNGO_2027_ROUTE =
  /^\/2027(?:\/(input|proposals|calls|tags|facilitate|moderate|export|admin))?$/

export function consultationReturn(search) {
  const next = new URLSearchParams(search).get('next')
  return next && YOUNGO_2027_ROUTE.test(next) ? next : null
}

export function consultationEntry(path, destination) {
  return destination ? path + '?next=' + encodeURIComponent(destination) : path
}

export const PHASES = [
  'draft',
  'open',
  'council_drafting',
  'decided',
  'published',
  'archived',
]

export const PHASE_LABELS = {
  draft: 'Not open yet',
  open: 'Open for input',
  council_drafting: 'Council drafting',
  decided: 'Decided',
  published: 'Workplan published',
  archived: 'Archived',
}

export const CONSULT_ROLES = ['council', 'facilitator', 'moderator']

export const CONSULT_ROLE_LABELS = {
  council: 'Council (export and read all input)',
  facilitator: 'Call facilitator (logs call input)',
  moderator: 'Moderator (reviews flags and pending posts)',
}

// The ten goal areas members rank (B1). LCOY, RCOY and COY are merged.
export const GOAL_AREAS = [
  { key: 'reforms', title: 'Reforms' },
  { key: 'advocacy', title: 'Advocacy' },
  { key: 'capacity_building', title: 'Capacity building' },
  { key: 'inclusion', title: 'Inclusion and accessibility' },
  { key: 'coys', title: 'L/R/GCOYs (LCOY, RCOY and COY)' },
  { key: 'operations', title: 'Operations' },
  { key: 'community', title: 'Community' },
  { key: 'secretariat', title: 'UNFCCC Secretariat relations' },
  { key: 'sb66_cop32', title: 'SB66 + COP32 organisation' },
  { key: 'pycc', title: 'PYCC' },
]

export const GOAL_AREA_KEYS = new Set(GOAL_AREAS.map((item) => item.key))

export function goalAreaTitle(key) {
  return GOAL_AREAS.find((item) => item.key === key)?.title || key || ''
}

// Reforms (C1): the 15 Workplan items plus "Revision of core values?", with the
// 2026 status as recorded in "YOUNGO's Workplan and Timeline 2026" (Jul 2026).
export const REFORMS = [
  { key: 'january_review', title: 'January Review', status2026: 'completed' },
  {
    key: 'funding_guidelines',
    title: 'Funding guidelines',
    status2026: 'completed',
  },
  {
    key: 'structure_reform',
    title: 'YOUNGO Structure Reform',
    status2026: 'in_progress',
  },
  {
    key: 'cct_guidelines',
    title: 'Conference Coordination Team guidelines',
    status2026: 'completed',
  },
  { key: 'gct_mandate', title: 'GCT mandate', status2026: 'completed' },
  { key: 'fp_mandate', title: 'FP mandate', status2026: 'in_progress' },
  { key: 'council_mandate', title: 'Council mandate', status2026: null },
  { key: 'at_guidelines', title: 'AT guidelines', status2026: 'in_progress' },
  {
    key: 'election_guidelines',
    title: 'Election guidelines',
    status2026: 'in_progress',
  },
  {
    key: 'coy_guidelines',
    title: 'L/R/GCOY guidelines revision',
    status2026: 'in_progress',
  },
  {
    key: 'selection_guidelines',
    title: 'Selection guidelines',
    status2026: 'partial',
  },
  { key: 'cp_mandate', title: 'CP mandate', status2026: 'completed' },
  {
    key: 'safeguarding_policy',
    title: 'Safeguarding policy',
    status2026: 'completed',
  },
  {
    key: 'reforms_process',
    title: 'Reforms Process guidelines',
    status2026: 'completed',
  },
  {
    key: 'partnership_guidelines',
    title: 'Partnership guidelines',
    status2026: null,
  },
  { key: 'core_values', title: 'Revision of core values?', status2026: null },
]

export const REFORM_KEYS = new Set(REFORMS.map((item) => item.key))

export const STATUS_2026_LABELS = {
  completed: 'Completed in 2026',
  in_progress: 'In progress in 2026',
  partial: 'Partly done in 2026',
  not_achieved: 'Could not be achieved in 2026',
}

export const REVIEW_CHOICES = ['keep', 'revise', 'drop']
export const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4', 'All year']
export const POINT_TYPES = ['priority', 'proposal', 'concern', 'question']
export const MAX_RANKED = 5
export const MAX_REFORMS = 5

// The MVP questions from section 3 of the v2 spec. visibility: aggregated
// answers are public as totals only; council answers are read by the Council
// with tags. Nothing here is public as an individual answer.
export const QUESTIONS = [
  {
    key: 'b1',
    part: 'B',
    type: 'ranking',
    visibility: 'aggregated',
    required: true,
    prompt: 'Rank up to five goal areas for 2027.',
  },
  {
    key: 'b2',
    part: 'B',
    type: 'text',
    visibility: 'council',
    prompt: 'What should YOUNGO do in 2027 that is missing above?',
  },
  {
    key: 'c1',
    part: 'C',
    type: 'multi',
    visibility: 'aggregated',
    required: true,
    prompt:
      'Which reforms must be finished or started in 2027? Choose up to 5.',
  },
  {
    key: 'c2',
    part: 'C',
    type: 'scale',
    visibility: 'aggregated',
    prompt:
      'How urgent is the YOUNGO Structure Reform? (1 = not urgent, 5 = most urgent)',
  },
  {
    key: 'd1',
    part: 'D',
    type: 'grid',
    visibility: 'aggregated',
    prompt:
      "For each goal area: should 2026's work be kept, revised or dropped in 2027?",
  },
  {
    key: 'e1',
    part: 'E',
    type: 'structured',
    visibility: 'tagged',
    requiredForMandateHolders: true,
    prompt:
      "My area's plan for 2027: what we plan to do, what we need from YOUNGO, who owns it, and which quarter.",
  },
  {
    key: 'e2',
    part: 'E',
    type: 'text',
    visibility: 'council',
    prompt: 'How should YOUNGO organise on the ground at SB66/COP32?',
  },
  {
    key: 'f1',
    part: 'F',
    type: 'multi',
    visibility: 'council',
    prompt: 'Which areas would you volunteer in?',
  },
]

export const QUESTION_KEYS = QUESTIONS.map((item) => item.key)

export const INDEPENDENT_ORGANIZATION = 'Independent / no organization'

export { REGIONS, WORKING_GROUPS }

export function cleanText(value, max) {
  return String(value ?? '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)
}

function uniqueList(value, allowed, max) {
  const list = Array.isArray(value) ? value : []
  const out = []
  for (const item of list) {
    const key = String(item || '')
    if (allowed.has(key) && !out.includes(key)) out.push(key)
  }
  return { list: out.slice(0, max), tooMany: out.length > max }
}

// ----- Phase rules ---------------------------------------------------------

function inputInstant(value) {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

/** Open phase accepts input only inside opensAt and closesAt. A missing bound stays open. */
export function isWithinInputWindow(cycle, now = Date.now()) {
  const opens = inputInstant(cycle?.opensAt)
  const closes = inputInstant(cycle?.closesAt)
  if (opens !== null && now < opens) return false
  if (closes !== null && now > closes) return false
  return true
}

export function isOpenForInput(
  cycle,
  { previewAccess = false, now = Date.now() } = {},
) {
  if (!cycle) return false
  if (cycle.phase === 'open') return isWithinInputWindow(cycle, now)
  return cycle.phase === 'draft' && Boolean(cycle.previewMode) && previewAccess
}

export function consultationCallEndsAt({ startsAt, durationMin }) {
  return new Date(startsAt).getTime() + (durationMin || 90) * 60_000
}

export function isPublicWorkplanUrl(value) {
  if (typeof value !== 'string') return false
  const link = value.trim()
  if (link.length > 500 || !/^https:\/\/[^/\\\s?#]/i.test(link)) return false
  try {
    const url = new URL(link)
    return (
      url.protocol === 'https:' &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    )
  } catch {
    return false
  }
}

export function canSeeConsultation(cycle, { previewAccess = false } = {}) {
  if (!cycle) return false
  if (cycle.phase !== 'draft') return true
  return Boolean(cycle.previewMode) && previewAccess
}

// ----- Attribution ---------------------------------------------------------

/**
 * The one display rule for every answer, proposal, comment and call point.
 * Names appear only when the person opted in and is not a minor. A minor's
 * organization is removed everywhere, the Council export included, so no
 * export carries a minor's personal data. The Council export (audience
 * 'council') keeps the non-identifying tags and an "Under 18" flag.
 */
export function attribution(row, { audience = 'member' } = {}) {
  const tags = row?.tags || {}
  const minor = Boolean(row?.isMinor)
  const name =
    row?.showName && !minor && row?.displayName ? row.displayName : null
  const wgs = Array.isArray(tags.wgs) ? tags.wgs : []
  return {
    name,
    organization: minor ? null : tags.organization || null,
    wgs,
    wgLabels: wgs.map(
      (slug) => WORKING_GROUPS.find((g) => g.slug === slug)?.name || slug,
    ),
    region: tags.region || null,
    mapa: Boolean(tags.mapa),
    roles: Array.isArray(tags.roles) ? tags.roles : [],
    minor: audience === 'council' ? minor : undefined,
  }
}

export function attributionLine(view) {
  const parts = []
  if (view?.name) parts.push(view.name)
  if (view?.organization) parts.push(view.organization)
  if (view?.wgLabels?.length) parts.push(view.wgLabels.join(', '))
  if (view?.region) parts.push(view.region + (view.mapa ? ' (MAPA)' : ''))
  if (view?.roles?.length) parts.push(view.roles.join(', '))
  return parts.join(' · ') || 'Member'
}

// Hub roles carried as a tag. Derived from the account, read-only.
export function hubRoleTags(account, consultRoles = []) {
  const tags = []
  const role = account?.role || 'member'
  if (role === 'admin') tags.push('Admin')
  if (role === 'focal_point') tags.push('Focal point')
  if (role === 'wg_contact') tags.push('WG contact point')
  if (role === 'ngo_admin') tags.push('NGO admin')
  if (!tags.length) tags.push('Member')
  if (consultRoles.includes('council')) tags.push('Council')
  return tags
}

// ----- Validation ----------------------------------------------------------

export function validateTags(input, { accountUnder18 = false } = {}) {
  const fields = {}
  const organization = cleanText(input?.organization, 160)
  if (organization.length < 2)
    fields.organization = `Name your organization, or choose "${INDEPENDENT_ORGANIZATION}".`
  const { list: wgs } = uniqueList(input?.wgs, WORKING_GROUP_SLUGS, 6)
  const region = String(input?.region || '')
  if (!REGIONS.includes(region)) fields.region = 'Choose your region.'
  let under18 = input?.under18
  if (accountUnder18) under18 = true
  if (typeof under18 !== 'boolean')
    fields.under18 = 'Tell us whether you are under 18.'
  return {
    ok: Object.keys(fields).length === 0,
    fields,
    value: {
      organization,
      wgs,
      region,
      mapa: Boolean(input?.mapa),
      showName: Boolean(input?.showName) && under18 !== true,
      under18: under18 === true,
    },
  }
}

export function validateAnswers(input, { mandateHolder = false } = {}) {
  const fields = {}
  const answers = {}
  const ranked = uniqueList(input?.b1, GOAL_AREA_KEYS, MAX_RANKED)
  if (!ranked.list.length) fields.b1 = 'Rank at least one goal area.'
  if (ranked.tooMany) fields.b1 = `Rank no more than ${MAX_RANKED} areas.`
  answers.b1 = ranked.list
  answers.b2 = cleanText(input?.b2, 4000)
  const reforms = uniqueList(input?.c1, REFORM_KEYS, MAX_REFORMS)
  if (!reforms.list.length) fields.c1 = 'Choose at least one reform.'
  if (reforms.tooMany) fields.c1 = `Choose no more than ${MAX_REFORMS} reforms.`
  answers.c1 = reforms.list
  const urgency = Number(input?.c2)
  answers.c2 =
    input?.c2 === null || input?.c2 === undefined || input?.c2 === ''
      ? null
      : Number.isInteger(urgency) && urgency >= 1 && urgency <= 5
        ? urgency
        : ((fields.c2 = 'Choose a number from 1 to 5.'), null)
  const grid = {}
  const rawGrid =
    input?.d1 && typeof input.d1 === 'object' && !Array.isArray(input.d1)
      ? input.d1
      : {}
  for (const area of GOAL_AREAS) {
    const choice = String(rawGrid[area.key] || '')
    if (REVIEW_CHOICES.includes(choice)) grid[area.key] = choice
  }
  answers.d1 = grid
  const plan = input?.e1 && typeof input.e1 === 'object' ? input.e1 : {}
  const quarter = String(plan.quarter || '')
  answers.e1 = {
    area: cleanText(plan.area, 160),
    plan: cleanText(plan.plan, 4000),
    needs: cleanText(plan.needs, 2000),
    owner: cleanText(plan.owner, 160),
    quarter: QUARTERS.includes(quarter) ? quarter : '',
  }
  if (mandateHolder && answers.e1.plan.length < 10)
    fields.e1 =
      "As a mandate holder, add your area's 2027 plan (at least a sentence)."
  answers.e2 = cleanText(input?.e2, 4000)
  answers.f1 = uniqueList(input?.f1, GOAL_AREA_KEYS, GOAL_AREAS.length).list
  return { ok: Object.keys(fields).length === 0, fields, value: answers }
}

export function answerIsEmpty(key, value) {
  if (value === null || value === undefined || value === '') return true
  if (Array.isArray(value)) return value.length === 0
  if (key === 'd1') return Object.keys(value).length === 0
  if (key === 'e1')
    return !value.plan && !value.needs && !value.owner && !value.area
  return false
}

export function validateProposal(input) {
  const fields = {}
  const title = cleanText(input?.title, 140)
  const body = cleanText(input?.body, 4000)
  const ask = cleanText(input?.ask, 1000)
  const goalArea = String(input?.goalArea || '')
  if (title.length < 5) fields.title = 'Give the proposal a short title.'
  if (body.length < 20)
    fields.body = 'Describe the proposal in at least a sentence or two.'
  if (!GOAL_AREA_KEYS.has(goalArea)) fields.goalArea = 'Choose a goal area.'
  return {
    ok: Object.keys(fields).length === 0,
    fields,
    value: { title, body, ask, goalArea },
  }
}

export function validateComment(input) {
  const body = cleanText(input?.body, 2000)
  const fields = body.length < 2 ? { body: 'Write a comment first.' } : {}
  return { ok: !fields.body, fields, value: { body } }
}

export function validateCallPoint(input) {
  const fields = {}
  const text = cleanText(input?.text, 4000)
  if (text.length < 5) fields.text = 'Summarise the point that was raised.'
  const goalArea = String(input?.goalArea || '')
  if (!GOAL_AREA_KEYS.has(goalArea)) fields.goalArea = 'Choose a goal area.'
  const pointType = String(input?.pointType || '')
  if (!POINT_TYPES.includes(pointType)) fields.pointType = 'Choose a type.'
  const region = String(input?.region || '')
  const speakerUnder18 = Boolean(input?.speakerUnder18)
  const speakerName = speakerUnder18 ? '' : cleanText(input?.speakerName, 160)
  return {
    ok: Object.keys(fields).length === 0,
    fields,
    value: {
      text,
      goalArea,
      pointType,
      tags: {
        organization: speakerUnder18 ? '' : cleanText(input?.organization, 160),
        wgs: uniqueList(input?.wgs, WORKING_GROUP_SLUGS, 6).list,
        region: REGIONS.includes(region) ? region : '',
        mapa: Boolean(input?.mapa),
        roles: [],
      },
      speakerName,
      speakerUnder18,
      // A name is stored only when the speaker agreed on the call.
      showName: Boolean(speakerName) && Boolean(input?.nameAgreed),
      publishAsProposal:
        pointType === 'proposal' && Boolean(input?.publishAsProposal),
      proposalTitle: cleanText(input?.proposalTitle, 140),
    },
  }
}

export function validateCall(input) {
  const fields = {}
  const title = cleanText(input?.title, 160)
  if (title.length < 3) fields.title = 'Give the call a title.'
  const startsAt = new Date(String(input?.startsAt || ''))
  if (Number.isNaN(startsAt.getTime())) fields.startsAt = 'Give the start time.'
  const duration = Number(input?.durationMin || 90)
  if (!Number.isInteger(duration) || duration < 15 || duration > 480)
    fields.durationMin = 'Use a length between 15 and 480 minutes.'
  const meetingUrl = cleanText(input?.meetingUrl, 500)
  if (meetingUrl && !/^https:\/\//.test(meetingUrl))
    fields.meetingUrl = 'Use an https:// meeting link.'
  const notesUrl = cleanText(input?.notesUrl, 500)
  if (notesUrl && !/^https:\/\//.test(notesUrl))
    fields.notesUrl = 'Use an https:// link.'
  return {
    ok: Object.keys(fields).length === 0,
    fields,
    value: {
      title,
      topic: cleanText(input?.topic, 1000),
      startsAt: Number.isNaN(startsAt.getTime())
        ? null
        : startsAt.toISOString(),
      durationMin: duration,
      meetingUrl,
      notesUrl,
      timeConfirmed: input?.timeConfirmed === true,
    },
  }
}

export const SUGGESTED_TIME_LABEL =
  'Suggested time — to be confirmed by the GCT'

// ----- Moderation ----------------------------------------------------------

export const AUTO_HIDE_FLAGS = 3

export function initialStatus({ isMinor }) {
  return isMinor ? 'pending' : 'published'
}

export function shouldAutoHide(openFlags, status) {
  return status === 'published' && openFlags >= AUTO_HIDE_FLAGS
}

export function nextModerationStatus(action, status) {
  if (action === 'approve' && status === 'pending') return 'published'
  if (action === 'hide' && ['pending', 'published'].includes(status))
    return 'hidden'
  if (action === 'restore' && status === 'hidden') return 'published'
  return null
}

// ----- Export --------------------------------------------------------------

// Spreadsheet apps execute cells that start with these characters.
export function csvCell(value) {
  let text =
    value === null || value === undefined
      ? ''
      : Array.isArray(value)
        ? value.join('; ')
        : typeof value === 'object'
          ? JSON.stringify(value)
          : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(columns, rows) {
  const lines = [columns.map((column) => csvCell(column.label)).join(',')]
  for (const row of rows)
    lines.push(columns.map((column) => csvCell(row[column.key])).join(','))
  return lines.join('\r\n') + '\r\n'
}

export const EXPORT_COLUMNS = [
  { key: 'record', label: 'Record' },
  { key: 'source', label: 'Source' },
  { key: 'id', label: 'ID' },
  { key: 'createdAt', label: 'Created (UTC)' },
  { key: 'call', label: 'Call' },
  { key: 'goalArea', label: 'Goal area' },
  { key: 'question', label: 'Question' },
  { key: 'pointType', label: 'Point type' },
  { key: 'value', label: 'Answer' },
  { key: 'title', label: 'Title' },
  { key: 'text', label: 'Text' },
  { key: 'name', label: 'Name (opted in)' },
  { key: 'organization', label: 'Organization' },
  { key: 'wgs', label: 'Working groups' },
  { key: 'region', label: 'Region' },
  { key: 'mapa', label: 'MAPA' },
  { key: 'roles', label: 'Hub roles' },
  { key: 'minor', label: 'Under 18' },
  { key: 'upvotes', label: 'Upvotes' },
  { key: 'comments', label: 'Comments' },
  { key: 'status', label: 'Status' },
  { key: 'demo', label: 'Demo data' },
]

export function formatAnswer(key, value) {
  if (value === null || value === undefined) return ''
  if (key === 'b1')
    return value.map((area, index) => `${index + 1}. ${goalAreaTitle(area)}`)
  if (key === 'c1')
    return value.map(
      (reform) => REFORMS.find((item) => item.key === reform)?.title || reform,
    )
  if (key === 'f1') return value.map((area) => goalAreaTitle(area))
  if (key === 'd1')
    return Object.entries(value).map(
      ([area, choice]) => `${goalAreaTitle(area)}: ${choice}`,
    )
  if (key === 'e1')
    return [
      value.area && `Area: ${value.area}`,
      value.plan && `Plan: ${value.plan}`,
      value.needs && `Needs: ${value.needs}`,
      value.owner && `Owner: ${value.owner}`,
      value.quarter && `When: ${value.quarter}`,
    ].filter(Boolean)
  return value
}

// Totals for aggregated questions, with any group under 5 suppressed.
export const MIN_GROUP = 5

export function tallyAnswers(answerRows) {
  const counts = { b1: {}, c1: {}, c2: {} }
  let respondents = 0
  for (const row of answerRows) {
    if (row.key === 'b1') {
      respondents += 1
      row.value.forEach((area, index) => {
        counts.b1[area] = (counts.b1[area] || 0) + (MAX_RANKED - index)
      })
    }
    if (row.key === 'c1')
      for (const reform of row.value)
        counts.c1[reform] = (counts.c1[reform] || 0) + 1
    if (row.key === 'c2' && row.value)
      counts.c2[row.value] = (counts.c2[row.value] || 0) + 1
  }
  if (respondents < MIN_GROUP)
    return { respondents, suppressed: true, counts: null }
  return { respondents, suppressed: false, counts }
}
