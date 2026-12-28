import { dayKey } from './time.js'
export { dayKey } from './time.js'

// Pure helpers for the member Home: the day-by-day agenda, the adaptive
// "Needs you" cards, and the SB66 run-up. Every input is explicit (now, tz)
// so node --test can pin them.

const EVENT_LABEL = {
  constituency_call: 'Constituency call',
  wg_call: 'WG call',
  wgf: 'Forum',
  unfccc_session: 'UNFCCC',
  webinar: 'Webinar',
  coordination: 'Coordination',
}

const DAY_MS = 86_400_000

function dayDiff(fromKey, toKey) {
  return Math.round((Date.parse(toKey) - Date.parse(fromKey)) / DAY_MS)
}

function relativeDay(diff) {
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  return `In ${diff} days`
}

/** One list of deadlines, decisions and meetings, grouped by local day. */
export function buildAgenda({ week = [], closing = [], now, tz }) {
  const nowMs = new Date(now).getTime()
  const todayKey = dayKey(now, tz)
  const items = [
    ...closing
      .filter((x) => x.deadlineAt)
      .map((x) => ({
        id: `${x.kind}-${x.slug}`,
        kind: x.kind === 'decision' ? 'decision' : 'deadline',
        label: x.kind === 'decision' ? 'Decision' : 'Deadline',
        title: x.title,
        group: x.wg?.name || (x.kind === 'decision' ? 'Council' : null),
        groupSlug: x.wg?.slug || null,
        at: x.deadlineAt,
        href:
          x.kind === 'filing'
            ? '/calendar/' + x.slug
            : `${x.kind === 'decision' ? '/council' : '/submissions'}/${x.slug}`,
      })),
    ...week
      .filter((e) => e.startsAt)
      .map((e) => ({
        id: `event-${e.slug}`,
        kind: 'meeting',
        label: EVENT_LABEL[e.type] || 'Meeting',
        title: e.title,
        group: e.wg?.name || null,
        groupSlug: e.wg?.slug || null,
        at: e.startsAt,
        endsAt: e.endsAt || null,
        href: `/calendar/${e.slug}`,
        event: e,
      })),
  ]
    .map((item) => ({
      ...item,
      past: new Date(item.endsAt || item.at).getTime() < nowMs,
    }))
    .sort((a, b) => new Date(a.at) - new Date(b.at))

  const days = new Map()
  for (const item of items) {
    const key = dayKey(item.at, tz)
    const diff = dayDiff(todayKey, key)
    if (diff < 0 || diff >= 7) continue
    if (!days.has(key)) {
      const date = new Date(item.at)
      days.set(key, {
        key,
        diff,
        isToday: diff === 0,
        weekday:
          diff === 0
            ? 'Today'
            : new Intl.DateTimeFormat('en-GB', {
                weekday: 'short',
                ...(tz ? { timeZone: tz } : {}),
              }).format(date),
        dayNumber: new Intl.DateTimeFormat('en-GB', {
          day: 'numeric',
          ...(tz ? { timeZone: tz } : {}),
        }).format(date),
        relative:
          diff === 0
            ? new Intl.DateTimeFormat('en-GB', {
                weekday: 'short',
                ...(tz ? { timeZone: tz } : {}),
              }).format(date)
            : relativeDay(diff),
        items: [],
      })
    }
    days.get(key).items.push(item)
  }
  return [...days.values()].sort((a, b) => a.diff - b.diff)
}

export function filterAgenda(days, filter, groupSlugs = []) {
  const keep = (item) => {
    if (filter === 'deadlines') return item.kind !== 'meeting'
    if (filter === 'meetings') return item.kind === 'meeting'
    if (filter === 'groups') return groupSlugs.includes(item.groupSlug)
    return true
  }
  return days
    .map((day) => ({ ...day, items: day.items.filter(keep) }))
    .filter((day) => day.items.length > 0)
}

/** "4 h 58 m", "2 d 3 h", or "closed". */
export function timeLeft(iso, now) {
  const ms = new Date(iso).getTime() - new Date(now).getTime()
  if (ms <= 0) return 'closed'
  const mins = Math.floor(ms / 60_000)
  const days = Math.floor(mins / 1440)
  const hours = Math.floor((mins % 1440) / 60)
  if (days > 0) return `${days} d ${hours} h`
  return `${hours} h ${mins % 60} m`
}

/** True when a pinned announcement uses the structured engagement layout. */
export function isEngagement(item) {
  return (
    item?.layout === 'engagement' &&
    Array.isArray(item.streams) &&
    item.streams.length > 0
  )
}

/**
 * Workstreams of an engagement announcement, with the ones its callout
 * names as the priority flagged (a stream is a priority when the callout
 * mentions one of its documents, e.g. "the FP mandate").
 */
export function engagementStreams(item) {
  const callout = String(item?.callout?.body || '').toLowerCase()
  return (item?.streams || []).map((stream) => ({
    ...stream,
    priority: Boolean(
      callout &&
      (stream.docs || []).some(
        (doc) => doc.label && callout.includes(doc.label.toLowerCase()),
      ),
    ),
  }))
}

/**
 * The adaptive cards at the top of Home, most urgent first. Each card says
 * why it is shown so the page never feels arbitrary.
 */
export function attentionCards({
  closing = [],
  pinned = [],
  hasWorkspace,
  now,
}) {
  const nowMs = new Date(now).getTime()
  const cards = []
  const next = closing
    .filter((x) => x.deadlineAt && new Date(x.deadlineAt).getTime() > nowMs)
    .sort((a, b) => new Date(a.deadlineAt) - new Date(b.deadlineAt))[0]
  if (next) {
    const hours = (new Date(next.deadlineAt).getTime() - nowMs) / 3_600_000
    if (hours <= 72) {
      cards.push({
        type: 'deadline',
        size: hours <= 24 ? 'lg' : 'md',
        item: next,
        reason: 'Shown first: it closes soonest.',
      })
    }
  }
  if (!hasWorkspace) {
    cards.push({
      type: 'joinGroup',
      size: 'md',
      reason: 'Shown because you have not joined a working group yet.',
    })
  }
  for (const item of pinned.filter(isEngagement)) {
    cards.push({
      type: 'engagement',
      size: 'md',
      item,
      streams: engagementStreams(item),
      reason: 'Pinned for the whole constituency.',
    })
  }
  return cards
}

/** COP31 closed 22 November 2026; SB66 opens 7 June 2027 in Bonn. */
export const COP31_CLOSED_AT = '2026-11-22T00:00:00Z'

export function sb66Runway({ opensAt, now, submissions = [] }) {
  const start = Date.parse(COP31_CLOSED_AT)
  const end = Date.parse(opensAt)
  const nowMs = new Date(now).getTime()
  const span = end - start
  const clamp = (n) => Math.min(100, Math.max(0, n))
  const pct = clamp(((nowMs - start) / span) * 100)
  const days = Math.max(0, Math.ceil((end - nowMs) / DAY_MS))
  const ticks = []
  const cursor = new Date(start)
  cursor.setUTCDate(1)
  cursor.setUTCMonth(cursor.getUTCMonth() + 1)
  while (cursor.getTime() < end) {
    ticks.push({
      key: cursor.toISOString().slice(0, 7),
      label: new Intl.DateTimeFormat('en-GB', {
        month: 'short',
        timeZone: 'UTC',
      }).format(cursor),
      pct: clamp(((cursor.getTime() - start) / span) * 100),
    })
    cursor.setUTCMonth(cursor.getUTCMonth() + 1)
  }
  const before = submissions
    .filter((s) => {
      const t = Date.parse(s.deadlineAt)
      return Number.isFinite(t) && t > nowMs && t < end
    })
    .sort((a, b) => Date.parse(a.deadlineAt) - Date.parse(b.deadlineAt))
  return {
    days,
    weeks: Math.round((days / 7) * 10) / 10,
    pct: Math.round(pct),
    ticks,
    before,
  }
}

/** Expand outcome counts into one cell per ask, in legend order. */
export function waffleCells(categories) {
  return categories.flatMap((c) =>
    Array.from({ length: c.count }, (_, i) => ({
      key: `${c.key}-${i}`,
      category: c.key,
    })),
  )
}

const FILING_ZONE = 'Europe/Berlin'

/**
 * The Home "Closing soon" strip: the next `limit` filings. Dated filings that
 * have not closed come first (soonest first); undated ones only fill the gap.
 */
export function closingSoonFilings(filings, now, limit = 4) {
  const nowMs = new Date(now).getTime()
  const rows = Array.isArray(filings) ? filings : []
  const dated = rows
    .filter((f) => f.deadlineAt && Date.parse(f.deadlineAt) >= nowMs)
    .sort((a, b) => Date.parse(a.deadlineAt) - Date.parse(b.deadlineAt))
  const undated = rows.filter((f) => !f.deadlineAt)
  const closed = rows.filter(
    (f) => f.deadlineAt && Date.parse(f.deadlineAt) < nowMs,
  )
  return [...dated, ...undated, ...closed].slice(0, limit)
}

/** Berlin-calendar countdown pill: Today, Tomorrow, In 12d; "Next up ·" on the first card. */
export function filingCountdown(iso, now, { next = false } = {}) {
  if (!iso) return { label: 'No date yet', tone: 'neutral' }
  const diff = dayDiff(dayKey(now, FILING_ZONE), dayKey(iso, FILING_ZONE))
  if (diff < 0) return { label: 'Closed', tone: 'danger' }
  let text
  let tone = 'neutral'
  if (diff === 0) {
    text = 'Today'
    tone = 'danger'
  } else if (diff === 1) {
    text = 'Tomorrow'
    tone = 'danger'
  } else {
    text = next ? `in ${diff}d` : `In ${diff}d`
    if (diff <= 7) tone = 'warn'
  }
  return { label: next ? `Next up · ${text}` : text, tone }
}
