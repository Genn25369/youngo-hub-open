import { WORKING_GROUPS } from './workingGroups.js'

const GROUP_NAMES = new Map(WORKING_GROUPS.map((g) => [g.slug, g.name]))
const groupNameFor = (slug) => GROUP_NAMES.get(slug) || null

// "This week" public actions: the selection rule that decides which
// contact-point submissions may appear on public pages. It runs on the server
// over rows the database query already narrowed; this second pass is defence
// in depth and the only place public fields are chosen.
//
// Adapted from the 16 Dec 2026 staging handoff reference rule.

// The one working group in the contact-point pilot. Override per deploy with
// PUBLIC_ACTIONS_PILOT_WG; changing it needs no code change.
export const DEFAULT_PILOT_WG = 'gender'
export const THIS_WEEK_LIMIT = 3
export const THIS_WEEK_HORIZON_DAYS = 7
export const ACTION_STATUSES = Object.freeze([
  'draft',
  'pending_review',
  'open',
  'closed',
  'withdrawn',
])
export const ACTION_VISIBILITIES = Object.freeze(['public', 'member'])

const HAS_OFFSET = /(?:Z|[+-]\d\d:\d\d)$/
const DAY = 86_400_000

function stamp(value) {
  if (value instanceof Date) return value.getTime()
  return typeof value === 'string' && HAS_OFFSET.test(value.trim())
    ? Date.parse(value)
    : NaN
}

export function isValidTimeZone(zone) {
  if (typeof zone !== 'string' || !zone.trim() || zone.length > 64) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

export function safeHttpsUrl(value) {
  if (typeof value !== 'string' || value.length > 2000) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}

const text = (value) => (typeof value === 'string' ? value.trim() : '')
// Public labels must be a role or team, never personal contact details.
const looksPersonal = (value) => /@|\+?\d[\d\s().-]{6,}\d/.test(value)

/**
 * @param {Array<object>} rows camelCase rows (see publicActionRow)
 * @param {number} now epoch ms
 */
export function selectThisWeek(rows, now) {
  if (!Number.isFinite(now)) throw new TypeError('A valid clock is required')
  const horizon = now + THIS_WEEK_HORIZON_DAYS * DAY
  return (rows || [])
    .flatMap((row) => {
      if (!row || row.visibility !== 'public' || row.status !== 'open')
        return []
      const end = stamp(row.deadlineAt)
      const reviewed = stamp(row.reviewedAt)
      if (!(reviewed <= now && end > now && end <= horizon)) return []
      const title = text(row.title)
      const ownerTeam = text(row.ownerTeam)
      const deadlineZone = text(row.deadlineZone)
      if (!title || !ownerTeam || looksPersonal(ownerTeam)) return []
      if (!isValidTimeZone(deadlineZone)) return []
      if (![row.sourceUrl, row.nextActionUrl].every(safeHttpsUrl)) return []
      return [
        {
          title,
          workingGroup: row.workingGroup
            ? { slug: row.workingGroup.slug, name: row.workingGroup.name }
            : null,
          ownerTeam,
          deadlineAt: new Date(end).toISOString(),
          deadlineZone,
          sourceUrl: row.sourceUrl,
          sourceHost: new URL(row.sourceUrl).host,
          sourceLabel: new URL(row.sourceUrl).host,
          nextActionUrl: row.nextActionUrl,
          nextActionLabel: text(row.nextActionLabel) || 'Take part',
        },
      ]
    })
    .sort((a, b) => Date.parse(a.deadlineAt) - Date.parse(b.deadlineAt))
    .slice(0, THIS_WEEK_LIMIT)
}

/** Validates a contact-point submission. Returns { value } or { fields }. */
export function validateActionInput(input = {}) {
  const fields = {}
  const title = text(input.title)
  if (title.length < 4 || title.length > 160)
    fields.title = 'Give a title of 4–160 characters.'
  const sourceUrl = text(input.sourceUrl)
  if (!safeHttpsUrl(sourceUrl))
    fields.sourceUrl = 'Link the official source with an https:// address.'
  const deadlineAt = text(input.deadlineAt)
  const deadline = stamp(deadlineAt)
  if (!Number.isFinite(deadline))
    fields.deadlineAt =
      'Give the deadline with its UTC offset, e.g. 2027-01-15T23:59:00+01:00.'
  const deadlineZone = text(input.deadlineZone)
  if (!isValidTimeZone(deadlineZone))
    fields.deadlineZone = 'Choose the deadline time zone, e.g. Europe/Berlin.'
  const ownerTeam = text(input.ownerTeam)
  if (ownerTeam.length < 2 || ownerTeam.length > 80)
    fields.ownerTeam = 'Name the owner team (2–80 characters).'
  else if (looksPersonal(ownerTeam))
    fields.ownerTeam =
      'Use a team or role label, not a personal email or phone number.'
  const nextActionUrl = text(input.nextActionUrl)
  if (!safeHttpsUrl(nextActionUrl))
    fields.nextActionUrl = 'Link the next action with an https:// address.'
  const nextActionLabel = text(input.nextActionLabel).slice(0, 60)
  const visibility = text(input.visibility) || 'member'
  if (!ACTION_VISIBILITIES.includes(visibility))
    fields.visibility = 'Choose public or member-only.'
  if (Object.keys(fields).length) return { fields }
  return {
    value: {
      title,
      sourceUrl,
      deadlineAt: new Date(deadline).toISOString(),
      deadlineZone,
      ownerTeam,
      nextActionUrl,
      nextActionLabel: nextActionLabel || null,
      visibility,
    },
  }
}

// ---- Curated UNFCCC filings (decision of 16 Dec 2026) ----
// Curated filings have no per-item review record; they are treated as reviewed.
// Times are the real portal close, recorded in UTC (…Z), shown in Bonn time,
// the zone the Home "Closing soon" cards already use.
export const FILING_ZONE = 'Europe/Berlin'

/** Label naming a filing's official source, from its host. */
export function filingSourceLabel(url) {
  if (!safeHttpsUrl(url)) return null
  const host = new URL(url).hostname.toLowerCase()
  if (host === 'submissions.unfccc.int') return 'UNFCCC submission portal'
  if (
    host === 'docs.unfccc.int' ||
    host === 'unfccc.int' ||
    host === 'www.unfccc.int'
  )
    return 'UNFCCC documents (unfccc.int)'
  return host
}

/**
 * Curated filings that may appear in "This week", as whitelisted public
 * items. A filing must be public and open (a future portal close), carry an
 * explicit offset, close within seven days, have a title and owner team, and
 * link only to a safe https source. The caller passes the curated catalogue
 * itself (shared/unfcccFilings.js), never event- or editor-supplied links.
 *
 * @param {Array<object>} filings rows of UNFCCC_FILINGS
 */
export function selectThisWeekFilings(filings, now) {
  if (!Number.isFinite(now)) throw new TypeError('A valid clock is required')
  const horizon = now + THIS_WEEK_HORIZON_DAYS * DAY
  return (filings || []).flatMap((filing) => {
    if (!filing) return []
    if (filing.visibility !== undefined && filing.visibility !== 'public')
      return []
    if (
      filing.status !== undefined &&
      !['open', 'published'].includes(filing.status)
    )
      return []
    // "not open yet": the portal call exists but does not accept inputs.
    if (/\bnot (?:yet )?open\b/i.test(String(filing.summary || ''))) return []
    const raw = filing.portalCloseAt ?? filing.deadlineAt
    const end = stamp(raw)
    if (!(end > now && end <= horizon)) return []
    const title = text(filing.title)
    const ownerTeam = text(filing.owner ?? filing.ownerTeam)
    if (!title || !ownerTeam || looksPersonal(ownerTeam)) return []
    const sourceUrl = filing.portalUrl
    if (!safeHttpsUrl(sourceUrl)) return []
    return [
      {
        title,
        workingGroup: filing.wg
          ? { slug: filing.wg, name: groupNameFor(filing.wg) }
          : null,
        ownerTeam,
        deadlineAt: new Date(end).toISOString(),
        deadlineZone: FILING_ZONE,
        sourceUrl,
        sourceHost: new URL(sourceUrl).host,
        sourceLabel: filingSourceLabel(sourceUrl),
        nextActionUrl: sourceUrl,
        nextActionLabel: text(filing.linkLabel) || 'Open the official source',
      },
    ]
  })
}

/** Hub-reviewed actions and curated filings: soonest first, at most three. */
export function mergeThisWeek(actions, filings, now) {
  const seen = new Set()
  return [
    ...selectThisWeek(actions, now),
    ...selectThisWeekFilings(filings, now),
  ]
    .sort((a, b) => Date.parse(a.deadlineAt) - Date.parse(b.deadlineAt))
    .filter((item) => {
      const key = item.title.toLowerCase() + '|' + item.deadlineAt
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, THIS_WEEK_LIMIT)
}
