/**
 * Working-group sessions published by Contact Points: link allowlist,
 * wall-clock to UTC conversion, and input validation. Shared by the CP form,
 * the API and the tests so the rules cannot drift.
 */

import { cleanLayout, composeSessionText } from './sessionLayout.js'

/** Hidden test group. Its sessions never appear in public listings. */
export const QA_GROUP = Object.freeze({
  slug: 'hub-qa',
  name: 'Hub QA (test only)',
})

export const SESSION_DURATIONS = Object.freeze([
  30, 45, 60, 90, 120, 150, 180, 240,
])
export const DEFAULT_DURATION = 90
export const TITLE_MIN = 4
export const TITLE_MAX = 160
export const DESCRIPTION_MAX = 2000
export const POSTER_MAX_BYTES = 5 * 1024 * 1024
/** Group emails per working group in any 24 hours. */
export const GROUP_EMAILS_PER_DAY = 3
/** Sessions a group may publish or submit in any 24 hours. */
export const SESSIONS_PER_DAY = 6

// Register and join links on these hosts publish at once. Anything else is
// held until staff approve it. Each entry matches the host and its subdomains.
const ALLOWED_HOST_SUFFIXES = [
  'zoom.us',
  'zoom.com',
  'jotform.com',
  'forms.gle',
  'meet.google.com',
  'teams.microsoft.com',
  'teams.live.com',
  'forms.office.com',
  'forms.microsoft.com',
  'youngohub.org',
  'lu.ma',
  'luma.com',
  'eventbrite.com',
  'eventbrite.co.uk',
  'eventbrite.ca',
  'eventbrite.com.au',
  'webex.com',
  'typeform.com',
  'tally.so',
  'airmeet.com',
  'hopin.com',
  'streamyard.com',
  'unfccc.int',
]
// Google Docs is allowed only for Google Forms.
const PATH_RULES = [{ host: 'docs.google.com', prefix: '/forms/' }]

export const ALLOWLIST_LABEL =
  'Zoom, Jotform, Google Forms or Meet, Microsoft Teams or Forms, Luma, Eventbrite, Webex, Typeform, Tally, StreamYard, UNFCCC, or YOUNGO Hub'

/**
 * Classify a register link. `ok` means it is a usable https URL;
 * `allowlisted` means it can publish without a staff check.
 */
export function registerLinkStatus(value) {
  const text = String(value ?? '').trim()
  if (!text) return { ok: false, reason: 'Add the Register or join link.' }
  let url
  try {
    url = new URL(text)
  } catch {
    return { ok: false, reason: 'Enter a full link starting with https://' }
  }
  if (url.protocol !== 'https:')
    return { ok: false, reason: 'Use a secure link starting with https://' }
  if (url.username || url.password)
    return { ok: false, reason: 'Links cannot contain a user name.' }
  if (text.length > 1000) return { ok: false, reason: 'This link is too long.' }
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  const matches = (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  const allowlisted =
    ALLOWED_HOST_SUFFIXES.some(matches) ||
    PATH_RULES.some(
      (rule) => host === rule.host && url.pathname.startsWith(rule.prefix),
    )
  return { ok: true, allowlisted, host, url: url.toString() }
}

export function isValidTimeZone(timeZone) {
  if (!timeZone || typeof timeZone !== 'string') return false
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone }).format(0)
    return true
  } catch {
    return false
  }
}

function zoneParts(ms, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(ms))
  const get = (type) => Number(parts.find((part) => part.type === type)?.value)
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') % 24,
    minute: get('minute'),
    second: get('second'),
  }
}

function offsetMs(ms, timeZone) {
  const p = zoneParts(ms, timeZone)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return asUtc - Math.floor(ms / 1000) * 1000
}

/**
 * "2026-12-06" + "16:00" in a named zone → ISO UTC string, or null when the
 * input is invalid or the time does not exist there (a daylight-saving gap).
 */
export function zonedTimeToUtc(date, time, timeZone) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''))
  const t = /^(\d{2}):(\d{2})$/.exec(String(time || ''))
  if (!d || !t || !isValidTimeZone(timeZone)) return null
  const [year, month, day, hour, minute] = [
    Number(d[1]),
    Number(d[2]),
    Number(d[3]),
    Number(t[1]),
    Number(t[2]),
  ]
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  if (hour > 23 || minute > 59) return null
  const wall = Date.UTC(year, month - 1, day, hour, minute)
  let guess = wall
  for (let i = 0; i < 4; i += 1) {
    const next = wall - offsetMs(guess, timeZone)
    if (next === guess) break
    guess = next
  }
  const check = zoneParts(guess, timeZone)
  if (
    check.year !== year ||
    check.month !== month ||
    check.day !== day ||
    check.hour !== hour ||
    check.minute !== minute
  )
    return null
  return new Date(guess).toISOString()
}

/** The wall-clock date and time of an instant in a zone, for editing. */
export function utcToZoned(iso, timeZone) {
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms) || !isValidTimeZone(timeZone)) return null
  const p = zoneParts(ms, timeZone)
  const pad = (n) => String(n).padStart(2, '0')
  return {
    date: `${p.year}-${pad(p.month)}-${pad(p.day)}`,
    time: `${pad(p.hour)}:${pad(p.minute)}`,
  }
}

export function zoneLabel(iso, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      timeZoneName: 'short',
      hour: '2-digit',
    }).formatToParts(new Date(iso))
    return parts.find((part) => part.type === 'timeZoneName')?.value || timeZone
  } catch {
    return timeZone
  }
}

/** "Sun 6 Dec 2026, 16:00" in the given zone. */
export function formatInZone(iso, timeZone, { withYear = true } = {}) {
  const at = new Date(iso)
  if (!Number.isFinite(at.getTime())) return ''
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  })
    .format(at)
    .replace(',', '')
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at)
  return `${day}, ${time}`
}

function timeOnly(iso, timeZone) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso))
}

/** "Sun 6 Dec 2026, 16:00–17:30 UTC" */
export function formatUtcRange(startsAt, endsAt) {
  const start = formatInZone(startsAt, 'UTC')
  if (!start) return ''
  return endsAt ? `${start}–${timeOnly(endsAt, 'UTC')} UTC` : `${start} UTC`
}

/** "Bangkok" for Asia/Bangkok, "Port of Spain" for America/Port_of_Spain. */
export function zoneCity(timeZone) {
  if (!timeZone || timeZone === 'UTC') return 'UTC'
  return String(timeZone).split('/').pop().replaceAll('_', ' ')
}

/** "23:00 Bangkok time (Mon 7 Dec)": the day is added only if it differs. */
export function localHint(iso, timeZone) {
  if (!isValidTimeZone(timeZone) || timeZone === 'UTC') return ''
  const utcDay = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
  }).format(new Date(iso))
  const localDay = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: 'numeric',
  }).format(new Date(iso))
  const label = `${zoneCity(timeZone)} time`
  const day =
    utcDay === localDay
      ? ''
      : ` (${new Intl.DateTimeFormat('en-GB', {
          timeZone,
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        })
          .format(new Date(iso))
          .replace(',', '')})`
  return `${timeOnly(iso, timeZone)} ${label}${day}`
}

function clean(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanBlock(value) {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Hub-hosted poster path produced by the upload endpoint. */
export function isHubPosterPath(value) {
  return /^\/media\/posters\/[0-9a-f-]{36}\.jpg$/.test(String(value || ''))
}

/**
 * Validate the CP form. Returns { ok, errors, value } where value has
 * startsAt/endsAt in UTC and the classified register link.
 */
export function validateSessionInput(
  input = {},
  { now = new Date(), groupName = '' } = {},
) {
  const errors = {}
  const title = clean(input.title)
  const description = cleanBlock(input.description)
  const timeZone = clean(input.timeZone) || 'UTC'
  const date = clean(input.date)
  const time = clean(input.time)
  const duration = Number(input.durationMinutes ?? DEFAULT_DURATION)
  const imageUrl = clean(input.imageUrl)
  const notifyEveryone = Boolean(input.notifyEveryone)

  if (title.length < TITLE_MIN || title.length > TITLE_MAX)
    errors.title = `Use a title between ${TITLE_MIN} and ${TITLE_MAX} characters.`
  if (description.length > DESCRIPTION_MAX)
    errors.description = `Keep the description to ${DESCRIPTION_MAX.toLocaleString('en')} characters.`
  if (!isValidTimeZone(timeZone)) errors.timeZone = 'Choose a time zone.'
  if (!Number.isInteger(duration) || duration < 15 || duration > 480)
    errors.durationMinutes = 'Choose a length between 15 minutes and 8 hours.'
  let startsAt = null
  if (!date) errors.date = 'Choose the date.'
  if (!time) errors.time = 'Choose the start time.'
  if (date && time && !errors.timeZone) {
    startsAt = zonedTimeToUtc(date, time, timeZone)
    if (!startsAt)
      errors.time = 'That time does not exist in this time zone. Pick another.'
  }
  const nowMs = new Date(now).getTime()
  if (startsAt) {
    const start = Date.parse(startsAt)
    if (start < nowMs + 5 * 60 * 1000)
      errors.date = 'The session must start in the future.'
    else if (start > nowMs + 400 * 86400000)
      errors.date = 'Choose a date within the next year.'
  }
  const layout = cleanLayout(input.layout, { groupName })
  Object.assign(errors, layout.errors)
  if (
    !errors.description &&
    composeSessionText({ layout: layout.value, extras: description }).length >
      DESCRIPTION_MAX
  )
    errors.description = `The template text and extras together must stay under ${DESCRIPTION_MAX.toLocaleString('en')} characters. Shorten the intro or extras.`
  const link = registerLinkStatus(input.registerUrl)
  if (!link.ok) errors.registerUrl = link.reason
  if (imageUrl && !isHubPosterPath(imageUrl))
    errors.imageUrl = 'Upload the poster again.'
  const endsAt =
    startsAt && Number.isInteger(duration)
      ? new Date(Date.parse(startsAt) + duration * 60000).toISOString()
      : null
  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: {
      title,
      description,
      timeZone,
      date,
      time,
      durationMinutes: duration,
      startsAt,
      endsAt,
      registerUrl: link.ok ? link.url : null,
      registerHost: link.ok ? link.host : null,
      linkAllowlisted: Boolean(link.ok && link.allowlisted),
      imageUrl: imageUrl || null,
      notifyEveryone,
      layout: layout.value,
    },
  }
}

export function slugify(value, max = 48) {
  const slug = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '')
  return slug || 'session'
}

/** Labels for the session states shown to CPs and staff. */
export const SESSION_STATUS = Object.freeze({
  published: ['chip-accent', 'Live'],
  pending_review: ['chip-warn', 'Waiting for staff check'],
  declined: ['chip-danger', 'Declined by staff'],
  cancelled: ['chip-neutral', 'Cancelled'],
  taken_down: ['chip-danger', 'Taken down by staff'],
})

export const EVERYONE_STATUS = Object.freeze({
  requested: ['chip-info', 'Everyone: requested'],
  approved: ['chip-accent', 'Everyone: approved'],
  declined: ['chip-neutral', 'Everyone: declined'],
})
