// Section feedback: the vocabulary and link rules shared by the browser form
// and the API, so a link the form accepts is a link the server accepts.

export const SECTION_FEEDBACK_TYPES = [
  { value: 'improvement', label: 'Improvement idea' },
  { value: 'outdated', label: 'Error or outdated info' },
  { value: 'missing_content', label: 'Missing content' },
  { value: 'other', label: 'Something else' },
]

export const SECTION_FEEDBACK_TYPE_VALUES = SECTION_FEEDBACK_TYPES.map(
  (item) => item.value,
)

// Statuses keep the stored values of the original feedback queue; only the
// labels the team and members read are new.
export const TICKET_STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'triaged', label: 'Triaged' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'needs_info', label: 'Needs info' },
  { value: 'resolved', label: 'Done' },
  { value: 'declined', label: 'Won’t do' },
]

/** Statuses after which the reporter can no longer write in the thread. */
export const CLOSED_TICKET_STATUSES = ['resolved', 'declined']

// Reporter-facing thread. `question` moves the ticket to needs_info,
// `resolution` to resolved and `decline` to declined; `answer` is the
// reporter answering a question, which moves it back to triaged.
export const STAFF_MESSAGE_KINDS = [
  'reply',
  'question',
  'resolution',
  'decline',
]
export const MESSAGE_STATUS_EFFECT = {
  question: 'needs_info',
  resolution: 'resolved',
  decline: 'declined',
}
export const MAX_MESSAGE_TEXT = 4000

/** Parse FB-0005, fb-5 or 5 into a ticket number, or null. */
export function parseTicketRef(value) {
  const match = /^(?:fb-?)?0*(\d{1,9})$/i.exec(String(value ?? '').trim())
  if (!match) return null
  const n = Number(match[1])
  return Number.isInteger(n) && n > 0 ? n : null
}

export const MAX_FEEDBACK_LINKS = 5
export const MAX_PUBLIC_FEEDBACK_LINKS = 3
export const MIN_FEEDBACK_TEXT = 10
export const MAX_FEEDBACK_TEXT = 4000

const DRIVE_HOSTS = new Set([
  'drive.google.com',
  'drive.usercontent.google.com',
])

/** Ticket reference shown to submitters and staff, e.g. FB-0012. */
export function ticketRef(number) {
  const n = Number(number)
  if (!Number.isInteger(n) || n < 1) return null
  return `FB-${String(n).padStart(4, '0')}`
}

/**
 * Validate one reference link.
 * Returns `{ ok: true, url, host, kind }` where kind is `drive`, `google_doc`
 * or `web`, or `{ ok: false, error }`. Bare domains get https://. Nothing is
 * fetched: the team opens the link themselves, so only the shape is checked.
 */
export function classifyFeedbackLink(raw) {
  let text = String(raw ?? '').trim()
  if (!text) return { ok: false, error: 'Enter a link.' }
  if (text.length > 2000) return { ok: false, error: 'This link is too long.' }
  if (/\s/.test(text))
    return { ok: false, error: 'A link cannot contain spaces.' }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`
  let url
  try {
    url = new URL(text)
  } catch {
    return { ok: false, error: 'This does not look like a web link.' }
  }
  if (!['http:', 'https:'].includes(url.protocol))
    return { ok: false, error: 'Only http and https links are accepted.' }
  if (url.username || url.password)
    return { ok: false, error: 'Remove the password or login from the link.' }
  const host = url.hostname.toLowerCase()
  if (
    !host.includes('.') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^[\d.]+$/.test(host) ||
    host.includes(':')
  )
    return { ok: false, error: 'Use a public web address.' }
  let kind = 'web'
  if (DRIVE_HOSTS.has(host)) kind = 'drive'
  else if (host === 'docs.google.com') kind = 'google_doc'
  return { ok: true, url: url.toString(), host, kind }
}

export const FEEDBACK_LINK_KIND_LABEL = {
  drive: 'Google Drive',
  google_doc: 'Google Docs',
  web: 'Web link',
}

/**
 * Clean a list of links. Blank entries are dropped, duplicates collapse, and
 * every problem is reported with its position so the form can point at it.
 */
export function normalizeFeedbackLinks(
  list,
  { max = MAX_FEEDBACK_LINKS } = {},
) {
  const input = Array.isArray(list) ? list : []
  const links = []
  const errors = []
  const seen = new Set()
  input.forEach((entry, index) => {
    const raw = typeof entry === 'string' ? entry : entry?.url
    if (!String(raw ?? '').trim()) return
    const result = classifyFeedbackLink(raw)
    if (!result.ok) {
      errors.push({ index, message: result.error })
      return
    }
    if (seen.has(result.url)) return
    seen.add(result.url)
    links.push({ url: result.url, host: result.host, kind: result.kind })
  })
  if (links.length > max) {
    errors.push({ index: null, message: `Add at most ${max} links.` })
    links.length = max
  }
  return { links, errors }
}
