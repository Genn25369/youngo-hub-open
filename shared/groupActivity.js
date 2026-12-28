import { QA_GROUP } from './cpSessions.js'

const DAY = 86_400_000

/** Aligns with scheduler.js (2d, 7d reminders) and feed.js (14d closing soon). */
export const SUBMISSION_ALERT_WINDOWS_DAYS = Object.freeze([2, 7, 14])
export const UPCOMING_CALL_WINDOW_DAYS = 7
/** A group with nothing newer than this, and nothing ahead, is quiet. */
export const RECENT_ACTIVITY_DAYS = 60

const OPEN_SUB_STATES = new Set(['open', 'drafting', 'internal_review'])

const KIND_PRIORITY = {
  announcement: 5,
  submission_notification: 4,
  event: 3,
  submission: 2,
  activity: 1,
}

const KIND_LABELS = {
  announcement: 'Announcement',
  submission_notification: 'Submission alert',
  event: 'WG session',
  submission: 'Submission update',
  activity: 'Group activity',
}

function parseMs(value) {
  if (value == null || value === '') return NaN
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN
  if (value instanceof Date) return value.getTime()
  const ms = Date.parse(String(value))
  return Number.isFinite(ms) ? ms : NaN
}

function wgSlugOf(value) {
  if (!value) return null
  const slug = typeof value === 'string' ? value : value.slug
  const clean = String(slug || '').trim()
  if (!clean || clean === QA_GROUP.slug) return null
  return clean
}

function shortUtcDate(iso, now = new Date()) {
  const at = new Date(iso)
  const nowDate = new Date(now)
  const sameYear = at.getUTCFullYear() === nowDate.getUTCFullYear()
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(at)
}

function recencyLabel(iso, now = new Date()) {
  const nowMs = parseMs(now)
  const atMs = parseMs(iso)
  if (!Number.isFinite(atMs) || !Number.isFinite(nowMs)) return ''
  const diffDays = Math.floor(Math.max(0, nowMs - atMs) / DAY)
  if (diffDays === 0) return 'today'
  if (diffDays === 1) return 'yesterday'
  if (diffDays < 14) return `${diffDays}d ago`
  return shortUtcDate(iso, now)
}

export function emptyGroupActivity() {
  return {
    latestActivityAt: null,
    latestActivityKind: null,
    nextSubmissionAt: null,
    upcomingSubmissionCount: 0,
    nextEventAt: null,
  }
}

/**
 * Derive when the Hub's submission notification window fired for an upcoming
 * deadline (2d, 7d, or 14d prior). Returns null for past or distant deadlines.
 */
export function submissionAlertAt(deadlineIso, now = new Date()) {
  const nowMs = parseMs(now)
  const deadlineMs = parseMs(deadlineIso)
  if (!Number.isFinite(nowMs) || !Number.isFinite(deadlineMs)) return null
  const remaining = deadlineMs - nowMs
  if (remaining <= 0) return null
  for (const days of SUBMISSION_ALERT_WINDOWS_DAYS) {
    const windowMs = days * DAY
    if (remaining <= windowMs) {
      return new Date(Math.min(nowMs, deadlineMs - windowMs)).toISOString()
    }
  }
  return null
}

/**
 * Compute per-working-group activity summaries from announcements, events,
 * filings, submissions, notification records, public actions, negotiation
 * calls, and member-only workspace activities.
 */
export function buildGroupActivityMap({
  announcements = [],
  events = [],
  filings = [],
  submissions = [],
  notificationEvents = [],
  publicActions = [],
  negotiationCalls = [],
  wgActivities = [],
  now = new Date(),
} = {}) {
  const nowMs = parseMs(now)
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now()
  const nowDate = new Date(safeNow)
  const state = new Map()
  const seenUpcoming = new Map()

  const ensure = (slug) => {
    let entry = state.get(slug)
    if (!entry) {
      entry = {
        latestActivityMs: NaN,
        latestActivityKind: null,
        nextSubmissionMs: NaN,
        upcomingSubmissionCount: 0,
        nextEventMs: NaN,
      }
      state.set(slug, entry)
    }
    return entry
  }

  const recordActivity = (slug, atValue, kind) => {
    if (!slug) return
    const ms = parseMs(atValue)
    if (!Number.isFinite(ms) || ms > safeNow) return
    const entry = ensure(slug)
    const currentMs = entry.latestActivityMs
    const nextPriority = KIND_PRIORITY[kind] || 0
    const currentPriority = KIND_PRIORITY[entry.latestActivityKind] || 0
    if (
      !Number.isFinite(currentMs) ||
      ms > currentMs ||
      (ms === currentMs && nextPriority > currentPriority)
    ) {
      entry.latestActivityMs = ms
      entry.latestActivityKind = kind
    }
  }

  const recordUpcomingSubmission = (
    slug,
    deadlineValue,
    key = null,
    count = 1,
  ) => {
    if (!slug) return
    const ms = parseMs(deadlineValue)
    if (!Number.isFinite(ms) || ms <= safeNow) return
    const entry = ensure(slug)
    if (
      !Number.isFinite(entry.nextSubmissionMs) ||
      ms < entry.nextSubmissionMs
    ) {
      entry.nextSubmissionMs = ms
    }
    if (key) {
      let keys = seenUpcoming.get(slug)
      if (!keys) {
        keys = new Set()
        seenUpcoming.set(slug, keys)
      }
      if (keys.has(key)) return
      keys.add(key)
    }
    const delta = Number(count)
    entry.upcomingSubmissionCount +=
      Number.isFinite(delta) && delta > 0 ? delta : 1
  }

  const recordNextEvent = (slug, startsValue) => {
    if (!slug) return
    const ms = parseMs(startsValue)
    if (!Number.isFinite(ms) || ms <= safeNow) return
    const entry = ensure(slug)
    if (!Number.isFinite(entry.nextEventMs) || ms < entry.nextEventMs) {
      entry.nextEventMs = ms
    }
  }

  for (const item of announcements) {
    const slug = wgSlugOf(item?.wg)
    recordActivity(slug, item?.publishedAt, 'announcement')
  }

  for (const note of notificationEvents) {
    const slug = wgSlugOf(note?.wg)
    recordActivity(slug, note?.at, note?.kind || 'submission_notification')
  }

  for (const event of events) {
    if (!event || event.type === 'unfccc_session') continue
    const slug = wgSlugOf(event.wg)
    if (!slug) continue
    const publishedMs = parseMs(event.publishedAt)
    const hasPublished = Number.isFinite(publishedMs) && publishedMs <= safeNow
    if (hasPublished) {
      recordActivity(slug, publishedMs, 'event')
    }
    const startsMs = parseMs(event.startsAt)
    if (!Number.isFinite(startsMs)) continue
    if (startsMs <= safeNow) {
      recordActivity(slug, startsMs, 'event')
    } else {
      recordNextEvent(slug, startsMs)
      if (
        !hasPublished &&
        startsMs - safeNow <= UPCOMING_CALL_WINDOW_DAYS * DAY
      ) {
        recordActivity(
          slug,
          Math.min(safeNow, startsMs - UPCOMING_CALL_WINDOW_DAYS * DAY),
          'event',
        )
      }
    }
  }

  for (const filing of filings) {
    const slug = wgSlugOf(filing?.wg)
    if (!slug) continue
    if (filing?.deadlineAt) {
      recordUpcomingSubmission(
        slug,
        filing.deadlineAt,
        filing.slug ? `filing:${filing.slug}` : null,
      )
      const closeAlert = submissionAlertAt(filing.deadlineAt, nowDate)
      if (closeAlert)
        recordActivity(slug, closeAlert, 'submission_notification')
    }
    if (filing?.draftDueAt) {
      const draftAlert = submissionAlertAt(filing.draftDueAt, nowDate)
      if (draftAlert)
        recordActivity(slug, draftAlert, 'submission_notification')
    }
  }

  for (const sub of submissions) {
    if (!sub || !OPEN_SUB_STATES.has(sub.status)) continue
    const slug = wgSlugOf(sub.wg)
    if (!slug || !sub.deadlineAt) continue
    recordUpcomingSubmission(
      slug,
      sub.deadlineAt,
      sub.slug ? `submission:${sub.slug}` : null,
    )
    const alert = submissionAlertAt(sub.deadlineAt, nowDate)
    if (alert) recordActivity(slug, alert, 'submission_notification')
  }

  for (const action of publicActions) {
    const slug = wgSlugOf(action?.wg)
    if (!slug) continue
    if (action?.reviewedAt) {
      recordActivity(slug, action.reviewedAt, 'submission')
    }
    if (action?.deadlineAt) {
      recordUpcomingSubmission(
        slug,
        action.deadlineAt,
        null,
        action.openCount ?? 1,
      )
      const alert = submissionAlertAt(action.deadlineAt, nowDate)
      if (alert) recordActivity(slug, alert, 'submission_notification')
    }
  }

  for (const call of negotiationCalls) {
    const slug = wgSlugOf(call?.wg)
    if (!slug) continue
    if (call?.updatedAt) {
      recordActivity(slug, call.updatedAt, 'submission')
    }
    if (call?.deadlineAt) {
      recordUpcomingSubmission(slug, call.deadlineAt, null, call.openCount ?? 1)
      const alert = submissionAlertAt(call.deadlineAt, nowDate)
      if (alert) recordActivity(slug, alert, 'submission_notification')
    }
  }

  for (const act of wgActivities) {
    const slug = wgSlugOf(act?.wg)
    recordActivity(slug, act?.at, 'activity')
  }

  const out = new Map()
  for (const [slug, entry] of state) {
    out.set(slug, {
      latestActivityAt: Number.isFinite(entry.latestActivityMs)
        ? new Date(entry.latestActivityMs).toISOString()
        : null,
      latestActivityKind: entry.latestActivityKind,
      nextSubmissionAt: Number.isFinite(entry.nextSubmissionMs)
        ? new Date(entry.nextSubmissionMs).toISOString()
        : null,
      upcomingSubmissionCount: entry.upcomingSubmissionCount,
      nextEventAt: Number.isFinite(entry.nextEventMs)
        ? new Date(entry.nextEventMs).toISOString()
        : null,
    })
  }
  return out
}

/** True when a group did something recently or has a deadline or call ahead. */
export function hasRecentActivity(activity, now = new Date()) {
  const nowMs = parseMs(now)
  const latest = parseMs(activity?.latestActivityAt)
  return (
    nowMs - latest <= RECENT_ACTIVITY_DAYS * DAY ||
    parseMs(activity?.nextSubmissionAt) > nowMs ||
    parseMs(activity?.nextEventAt) > nowMs
  )
}

/**
 * Sort comparator: newest activity first, then soonest upcoming submission,
 * then soonest upcoming session, then alphabetical by name/slug.
 */
export function compareGroupsByActivity(a, b) {
  const actA = a?.activity || emptyGroupActivity()
  const actB = b?.activity || emptyGroupActivity()

  const latestA = parseMs(actA.latestActivityAt)
  const latestB = parseMs(actB.latestActivityAt)
  const hasLatestA = Number.isFinite(latestA)
  const hasLatestB = Number.isFinite(latestB)
  if (hasLatestA !== hasLatestB) return hasLatestA ? -1 : 1
  if (hasLatestA && latestA !== latestB) return latestB - latestA

  const subA = parseMs(actA.nextSubmissionAt)
  const subB = parseMs(actB.nextSubmissionAt)
  const hasSubA = Number.isFinite(subA)
  const hasSubB = Number.isFinite(subB)
  if (hasSubA !== hasSubB) return hasSubA ? -1 : 1
  if (hasSubA && subA !== subB) return subA - subB

  const eventA = parseMs(actA.nextEventAt)
  const eventB = parseMs(actB.nextEventAt)
  const hasEventA = Number.isFinite(eventA)
  const hasEventB = Number.isFinite(eventB)
  if (hasEventA !== hasEventB) return hasEventA ? -1 : 1
  if (hasEventA && eventA !== eventB) return eventA - eventB

  return String(a?.name || a?.slug || '').localeCompare(
    String(b?.name || b?.slug || ''),
  )
}

export function formatGroupActivity(activity, now = new Date()) {
  if (!activity) return null
  if (Number.isFinite(parseMs(activity.latestActivityAt))) {
    const kind = activity.latestActivityKind || 'activity'
    const kindLabel = KIND_LABELS[kind] || 'Activity'
    const when = recencyLabel(activity.latestActivityAt, now)
    return {
      kind,
      label: when ? `${kindLabel} · ${when}` : kindLabel,
      iso: activity.latestActivityAt,
    }
  }
  if (Number.isFinite(parseMs(activity.nextSubmissionAt))) {
    return {
      kind: 'upcoming_submission',
      label: `Submission closes ${shortUtcDate(activity.nextSubmissionAt, now)}`,
      iso: activity.nextSubmissionAt,
    }
  }
  if (Number.isFinite(parseMs(activity.nextEventAt))) {
    return {
      kind: 'upcoming_event',
      label: `Next session · ${shortUtcDate(activity.nextEventAt, now)}`,
      iso: activity.nextEventAt,
    }
  }
  return null
}

export function formatUpcomingSubmission(activity, now = new Date()) {
  if (!activity || !Number.isFinite(parseMs(activity.nextSubmissionAt))) {
    return null
  }
  return {
    label: `Submission closes ${shortUtcDate(activity.nextSubmissionAt, now)}`,
    count: activity.upcomingSubmissionCount || 1,
    iso: activity.nextSubmissionAt,
  }
}
