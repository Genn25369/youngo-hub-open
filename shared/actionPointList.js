// Action points Phase 1: pure helpers shared by the page and its tests.
// Time groups, plain-word deadlines, Bonn/UTC labels, type labels and .ics.

export const DAY = 86400000

export const TIME_GROUPS = [
  { key: 'overdue', label: 'Overdue' },
  { key: 'week', label: 'This week' },
  { key: 'later', label: 'Later' },
  { key: 'none', label: 'No deadline' },
]

function startOfDay(t) {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** Calendar days from today to the deadline, in the device's own time zone. */
export function calendarDaysUntil(iso, now = Date.now()) {
  return Math.round((startOfDay(Date.parse(iso)) - startOfDay(now)) / DAY)
}

export function timeGroupFor(iso, now = Date.now()) {
  if (!iso) return 'none'
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return 'none'
  if (t <= now) return 'overdue'
  return calendarDaysUntil(iso, now) <= 7 ? 'week' : 'later'
}

/** Plain words: "Overdue", "Closes today", "Due tomorrow", "Closes in 5 days". */
export function plainDeadline(iso, now = Date.now(), verb = 'Closes') {
  if (!iso) return null
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return null
  if (t <= now) {
    const days = Math.max(0, -calendarDaysUntil(iso, now))
    if (days === 0) return 'Overdue'
    return days + (days === 1 ? ' day overdue' : ' days overdue')
  }
  const days = calendarDaysUntil(iso, now)
  if (days <= 0) {
    const hours = Math.max(1, Math.round((t - now) / 3600000))
    return verb + ' in ' + hours + (hours === 1 ? ' hour' : ' hours')
  }
  if (days === 1) return verb + ' tomorrow'
  return verb + ' in ' + days + ' days'
}

function zoneName(iso, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    timeZoneName: 'short',
  }).formatToParts(new Date(iso))
  return parts.find((p) => p.type === 'timeZoneName')?.value || ''
}

function dateTime(iso, timeZone) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(iso))
}

/** Exact deadline in the device's own time zone, e.g. "Wed 30 Dec 2026, 22:59 GMT". */
export function exactLocal(iso) {
  if (!iso) return null
  const zone = zoneName(iso)
  return dateTime(iso) + (zone ? ' ' + zone : '')
}

/**
 * The same moment in Bonn time, "(Bonn: 23:59 CET)", or in UTC when the
 * device is already on Bonn time.
 */
export function bonnLabel(iso) {
  if (!iso) return null
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const time = (tz) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))
  if (deviceZone === 'Europe/Berlin') return '(UTC: ' + time('UTC') + ')'
  return (
    '(Bonn: ' +
    time('Europe/Berlin') +
    ' ' +
    zoneName(iso, 'Europe/Berlin') +
    ')'
  )
}

export const TYPE_LABELS = {
  apply: 'Apply',
  submit: 'Submit',
  attend: 'Attend',
  decide: 'Decide',
  do: 'Do',
  call: 'Call',
  submission: 'Submission',
  join: 'Join',
}

/** Type label and verb for an item, from its kind. */
export function typeFor(item) {
  switch (item.kind) {
    case 'call':
      return {
        key: 'call',
        label: 'Call',
        verb: 'Apply',
        deadlineVerb: 'Closes',
      }
    case 'unfccc':
      return {
        key: 'submission',
        label: 'Submission',
        verb: 'Submit',
        deadlineVerb: 'Closes',
      }
    case 'decision':
      return {
        key: 'decide',
        label: 'Decide',
        verb: 'Decide',
        deadlineVerb: 'Due',
      }
    case 'task':
      return { key: 'do', label: 'Do', verb: 'Do', deadlineVerb: 'Due' }
    case 'taskforce':
    case 'organisation':
      return { key: 'join', label: 'Join', verb: 'Join', deadlineVerb: 'Due' }
    default:
      return { key: 'do', label: 'Do', verb: 'Do', deadlineVerb: 'Due' }
  }
}

function byDeadline(a, b) {
  if (!a.deadlineAt && !b.deadlineAt) return 0
  if (!a.deadlineAt) return 1
  if (!b.deadlineAt) return -1
  return Date.parse(a.deadlineAt) - Date.parse(b.deadlineAt)
}

/**
 * Every action point once, from the API sections. Setup, onboarding and
 * renewal are left out: they live in the profile checklist.
 */
export function collectItems(data) {
  const all = [
    ...(data?.calls || []),
    ...(data?.unfccc || []),
    ...(data?.tasks || []),
    ...(data?.decisions || []),
    ...(data?.taskforces || []),
    ...(data?.organisation || []),
  ]
  const seen = new Set()
  return all.filter((item) => {
    if (!item || seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

/** Group items into Overdue / This week / Later / No deadline, sorted by deadline. */
export function groupByTime(items, now = Date.now()) {
  const groups = { overdue: [], week: [], later: [], none: [] }
  for (const item of items)
    groups[timeGroupFor(item.deadlineAt, now)].push(item)
  for (const key of Object.keys(groups)) groups[key].sort(byDeadline)
  return groups
}

/** The next deadline still ahead, or null. */
export function nextDeadline(items, now = Date.now()) {
  return (
    items
      .filter((i) => i.deadlineAt && Date.parse(i.deadlineAt) > now)
      .sort(byDeadline)[0] || null
  )
}

export function matchesSearch(item, query) {
  const q = String(query || '')
    .trim()
    .toLowerCase()
  if (!q) return true
  const hay = [
    item.title,
    item.detail,
    item.wgLabel,
    item.owner,
    typeFor(item).label,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return q.split(/\s+/).every((word) => hay.includes(word))
}

function icsEscape(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

function icsStamp(ms) {
  return new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')
}

/** A calendar file for one deadline: a 30-minute block ending at the deadline. */
export function deadlineIcs(item, url) {
  const end = Date.parse(item.deadlineAt)
  const start = end - 30 * 60000
  const type = typeFor(item)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//YOUNGO Hub//Action points//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' +
      String(item.id).replace(/[^a-zA-Z0-9:_-]/g, '-') +
      '@youngohub.org',
    'DTSTAMP:' + icsStamp(Date.now()),
    'DTSTART:' + icsStamp(start),
    'DTEND:' + icsStamp(end),
    'SUMMARY:' + icsEscape(type.verb + ': ' + item.title),
    'DESCRIPTION:' +
      icsEscape(
        'Deadline: ' +
          exactLocal(item.deadlineAt) +
          ' ' +
          bonnLabel(item.deadlineAt),
      ),
    ...(url ? ['URL:' + icsEscape(url)] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:' + icsEscape(item.title),
    'TRIGGER:-P1D',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.join('\r\n') + '\r\n'
}
