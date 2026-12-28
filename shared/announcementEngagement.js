import { linkTextVisible } from './linkText.js'

/**
 * Optional structured "engagement" layout for pinned announcements.
 * Plain announcements stay as a short banner; this layout is a card of
 * named actions (chats, documents) so raw URLs never appear as text.
 */
function isWebUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export const ENGAGEMENT_LAYOUT = 'engagement'
export const ENGAGEMENT_ICONS = Object.freeze([
  'comms',
  'finance',
  'governance',
  'structure',
])
const ICON_SET = new Set(ENGAGEMENT_ICONS)
const MAX_STREAMS = 8
const MAX_DOCS = 8
const MAX_CONSULTATIONS = 8
const MAX_AGENDA = 8
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

// Intro and callout may carry [label](https://…) links: limits count the
// text members see, and a raw web address is still refused.
const MAX_LINKED_RAW = 1600

function shownLength(value) {
  return linkTextVisible(value).length
}

function clean(value) {
  return String(value || '').trim()
}

export function looksLikeUrl(value) {
  const text = clean(value)
  if (!text) return false
  if (/^https?:\/\//i.test(text)) return true
  if (/^[\w.-]+\.[a-z]{2,}([/:?#].*)?$/i.test(text)) return true
  return text.includes('://')
}

function isIsoDateTime(value) {
  const text = clean(value)
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(
      text,
    )
  ) {
    return false
  }
  return Number.isFinite(new Date(text).getTime())
}

function consultationView(value, index, errors) {
  const path = `consultations[${index}]`
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    errors[path] =
      'Each consultation needs a title, start time, and registration link.'
    return null
  }
  const title = clean(value.title)
  if (title.length < 3 || title.length > 80) {
    errors[`${path}.title`] =
      'Enter a consultation name between 3 and 80 characters.'
  }
  if (looksLikeUrl(title)) {
    errors[`${path}.title`] = 'Use a human name, not a web address.'
  }
  const startsAt = clean(value.startsAt)
  const endsAt = clean(value.endsAt)
  if (!isIsoDateTime(startsAt)) {
    errors[`${path}.startsAt`] = 'Enter a valid ISO start date and time.'
  }
  if (endsAt && !isIsoDateTime(endsAt)) {
    errors[`${path}.endsAt`] = 'Enter a valid ISO end date and time.'
  }
  if (
    isIsoDateTime(startsAt) &&
    isIsoDateTime(endsAt) &&
    new Date(endsAt) <= new Date(startsAt)
  ) {
    errors[`${path}.endsAt`] = 'End time must be after the start time.'
  }
  const register = namedLink(
    value.register ?? {
      label: value.registerLabel,
      url: value.registerUrl,
    },
    errors,
    `${path}.register`,
    { required: true },
  )
  const eventSlug = clean(value.eventSlug).toLowerCase()
  if (eventSlug && !SLUG_PATTERN.test(eventSlug)) {
    errors[`${path}.eventSlug`] = 'Use a valid calendar event slug.'
  }
  return {
    title,
    startsAt: isIsoDateTime(startsAt)
      ? new Date(startsAt).toISOString()
      : startsAt,
    endsAt: isIsoDateTime(endsAt) ? new Date(endsAt).toISOString() : null,
    register,
    eventSlug: eventSlug || null,
  }
}

function consultationsView(value, errors) {
  if (value == null || value === '') return []
  if (!Array.isArray(value)) {
    errors.consultations = 'List the consultations as a series of meetings.'
    return []
  }
  if (value.length > MAX_CONSULTATIONS) {
    errors.consultations = `List at most ${MAX_CONSULTATIONS} consultations.`
  }
  return value
    .slice(0, MAX_CONSULTATIONS)
    .map((item, index) => consultationView(item, index, errors))
    .filter(Boolean)
}

function agendaView(value, errors) {
  if (value == null || value === '') return []
  if (!Array.isArray(value)) {
    errors.agenda = 'List the agenda as short numbered points.'
    return []
  }
  if (value.length > MAX_AGENDA) {
    errors.agenda = `List at most ${MAX_AGENDA} agenda items.`
  }
  return value.slice(0, MAX_AGENDA).map((item, index) => {
    const step = clean(item)
    const path = `agenda[${index}]`
    if (step.length < 3 || step.length > 160) {
      errors[path] = 'Enter an agenda item between 3 and 160 characters.'
    }
    if (looksLikeUrl(step)) {
      errors[path] = 'Do not put web addresses in the agenda.'
    }
    return step
  })
}

function namedLink(value, errors, path, { required = false } = {}) {
  if (value == null || value === '') {
    if (required) errors[path] = 'Add a label and a link.'
    return null
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    errors[path] = 'Provide a label and a URL.'
    return null
  }
  const label = clean(value.label)
  const url = clean(value.url)
  if (!label && !url) {
    if (required) errors[path] = 'Add a label and a link.'
    return null
  }
  if (label.length < 2 || label.length > 80) {
    errors[`${path}.label`] = 'Use a short name between 2 and 80 characters.'
  }
  if (looksLikeUrl(label)) {
    errors[`${path}.label`] = 'Use a human name, not a web address.'
  }
  if (!isWebUrl(url)) {
    errors[`${path}.url`] = 'Enter a full http:// or https:// URL.'
  }
  return { label, url }
}

function calloutView(value, errors) {
  if (value == null || value === '') return null
  if (typeof value === 'string') {
    const body = clean(value)
    if (!body) return null
    if (shownLength(body) > 240 || body.length > MAX_LINKED_RAW)
      errors.callout = 'Keep the callout to 240 characters.'
    if (looksLikeUrl(linkTextVisible(body)))
      errors.callout = 'Do not put web addresses in the callout.'
    return { title: '', body }
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    errors.callout = 'Provide callout text.'
    return null
  }
  const title = clean(value.title)
  const body = clean(value.body)
  if (title.length > 80)
    errors['callout.title'] = 'Keep the callout title to 80 characters.'
  if (!body || shownLength(body) > 240 || body.length > MAX_LINKED_RAW) {
    errors['callout.body'] = 'Enter callout text up to 240 characters.'
  }
  if (looksLikeUrl(title) || looksLikeUrl(linkTextVisible(body))) {
    errors.callout = 'Do not put web addresses in the callout.'
  }
  return { title, body }
}

function streamView(value, index, errors) {
  const path = `streams[${index}]`
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    errors[path] = 'Each workstream needs a title, summary, and chat link.'
    return null
  }
  const id = clean(value.id).toLowerCase()
  const title = clean(value.title)
  const summary = clean(value.summary)
  const icon = clean(value.icon)
  if (title.length < 3 || title.length > 80) {
    errors[`${path}.title`] =
      'Enter a workstream name between 3 and 80 characters.'
  }
  if (looksLikeUrl(title)) {
    errors[`${path}.title`] = 'Use a human name, not a web address.'
  }
  if (summary.length < 8 || summary.length > 160) {
    errors[`${path}.summary`] =
      'Enter a one-line description between 8 and 160 characters.'
  }
  if (looksLikeUrl(summary)) {
    errors[`${path}.summary`] = 'Do not put web addresses in the description.'
  }
  if (icon && !ICON_SET.has(icon)) {
    errors[`${path}.icon`] = 'Choose a supported workstream icon.'
  }
  const chat = namedLink(
    value.chat ?? { label: value.chatLabel, url: value.chatUrl },
    errors,
    `${path}.chat`,
    {
      required: true,
    },
  )
  const rawDocs = Array.isArray(value.docs) ? value.docs : []
  if (rawDocs.length > MAX_DOCS) {
    errors[`${path}.docs`] = `List at most ${MAX_DOCS} documents.`
  }
  const docs = rawDocs
    .slice(0, MAX_DOCS)
    .map((doc, docIndex) =>
      namedLink(doc, errors, `${path}.docs[${docIndex}]`, { required: true }),
    )
    .filter(Boolean)
  return {
    id: id || `stream-${index + 1}`,
    title,
    summary,
    icon: icon || null,
    chat,
    docs,
  }
}

/**
 * Validate and normalize optional engagement fields on an announcement.
 * Returns {} when the announcement is a plain banner.
 */
export function validateEngagementFields(payload, errors) {
  const layout = clean(payload?.layout)
  if (!layout) return {}
  if (layout !== ENGAGEMENT_LAYOUT) {
    errors.layout = 'Use the engagement layout, or leave layout blank.'
    return {}
  }
  const intro = clean(payload.intro)
  const introShown = shownLength(intro)
  if (introShown < 10 || introShown > 320 || intro.length > MAX_LINKED_RAW) {
    errors.intro = 'Enter a short introduction between 10 and 320 characters.'
  }
  if (looksLikeUrl(linkTextVisible(intro))) {
    errors.intro = 'Do not put web addresses in the introduction.'
  }
  const badge = clean(payload.badge)
  if (badge.length > 120) errors.badge = 'Keep the badge to 120 characters.'
  if (badge && looksLikeUrl(badge))
    errors.badge = 'Do not put web addresses in the badge.'

  const streamsInput = payload.streams
  if (!Array.isArray(streamsInput) || streamsInput.length < 1) {
    errors.streams = 'Add at least one workstream.'
  } else if (streamsInput.length > MAX_STREAMS) {
    errors.streams = `List at most ${MAX_STREAMS} workstreams.`
  }
  const streams = Array.isArray(streamsInput)
    ? streamsInput
        .slice(0, MAX_STREAMS)
        .map((item, index) => streamView(item, index, errors))
    : []

  const community = namedLink(payload.community, errors, 'community')
  const pack = namedLink(payload.pack, errors, 'pack')
  const callout = calloutView(payload.callout, errors)
  const consultations = consultationsView(payload.consultations, errors)
  const agenda = agendaView(payload.agenda, errors)

  return {
    layout: ENGAGEMENT_LAYOUT,
    intro,
    callout,
    streams,
    community,
    pack,
    badge: badge || null,
    ...(consultations.length ? { consultations } : {}),
    ...(agenda.length ? { agenda } : {}),
  }
}

export function engagementFields(payload = {}) {
  if (clean(payload.layout) !== ENGAGEMENT_LAYOUT) return {}
  const errors = {}
  const value = validateEngagementFields(payload, errors)
  if (Object.keys(errors).length) return { layout: ENGAGEMENT_LAYOUT, ...value }
  return value
}

export function isEngagementAnnouncement(item) {
  return (
    item?.layout === ENGAGEMENT_LAYOUT &&
    Array.isArray(item.streams) &&
    item.streams.length > 0
  )
}

export function announcementView(payload = {}, extras = {}) {
  return {
    slug: payload.slug || extras.slug || extras.contentKey || null,
    title: payload.title,
    body: payload.body,
    pinned: Boolean(payload.pinned),
    ctaUrl: payload.ctaUrl || null,
    ctaLabel: payload.ctaLabel || null,
    ctaDeadlineAt: payload.ctaDeadlineAt || null,
    wg: payload.wg || null,
    imageUrl: payload.imageUrl || null,
    publishedAt: extras.publishedAt || payload.publishedAt || null,
    ...engagementFields(payload),
  }
}
