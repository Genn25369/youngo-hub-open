import { isFilingBlock } from '../calendarEntries.js'
import { getPool } from '../db.js'
import { dispatchNotification } from './dispatcher.js'
import { verifiedMemberIds } from './triggers.js'
import { workingGroupLabel } from '../../../shared/workingGroups.js'
import { QA_GROUP } from '../../../shared/cpSessions.js'

export const EVENT_REMINDER_KINDS = Object.freeze([
  'tomorrow',
  'one_hour',
  'starting',
])

export const EVENT_REMINDER_OFFSETS_MS = Object.freeze({
  tomorrow: 24 * 60 * 60 * 1000,
  one_hour: 60 * 60 * 1000,
  starting: 0,
})

/** Reminders that missed their window by more than this are not created. */
export const MISSED_JOB_GRACE_MS = 60 * 60 * 1000

const REMINDABLE_TYPES = new Set(['constituency_call'])

function wantsAllMemberReminders(payload) {
  if (REMINDABLE_TYPES.has(clean(payload?.type))) return true
  return payload?.remindAllMembers === true
}

function clean(value) {
  return String(value || '').trim()
}

function isWebUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function hm(iso, tz) {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: tz,
  }).format(new Date(iso))
}

function zoneAbbr(iso, tz) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    timeZone: tz,
    timeZoneName: 'short',
  }).formatToParts(new Date(iso))
  return parts.find((part) => part.type === 'timeZoneName')?.value || tz
}

/** "Sat 5 Dec · 16:00 UTC · 23:00 ICT", or just UTC when the zone is UTC. */
export function formatEventWhen(iso, tz = 'UTC') {
  const at = new Date(iso)
  if (!Number.isFinite(at.getTime())) return ''
  const day = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(at)
  const utc = `${hm(iso, 'UTC')} UTC`
  let zone
  try {
    zone = zoneAbbr(iso, tz || 'UTC')
  } catch {
    zone = 'UTC'
  }
  if (!zone) zone = 'UTC'
  if (zone === 'UTC' || zone === 'GMT') return `${day} · ${utc}`
  return `${day} · ${utc} · ${hm(iso, tz)} ${zone}`
}

/**
 * A published event that should get reminders, or null. `wgSessions` maps
 * event slugs of Contact Point sessions to their working group: those get
 * group reminders unless the event reaches all members.
 */
export function remindableEvent(item, { wgSessions = new Map() } = {}) {
  const payload = item?.payload || item || {}
  const slug = clean(item?.contentKey || payload.slug)
  if (isFilingBlock(slug)) return null
  const type = clean(payload.type)
  const title = clean(payload.title)
  const startsAt = clean(payload.startsAt)
  const endsAt = clean(payload.endsAt)
  const startMs = Date.parse(startsAt)
  if (!slug || !title || !Number.isFinite(startMs)) return null
  const allMembers = wantsAllMemberReminders(payload)
  const sessionWg = wgSessions.get(slug) || null
  if (!allMembers && !sessionWg) return null
  if (item?.status && item.status !== 'published') return null
  const meetingUrl = clean(payload.meetingUrl)
  const wg = clean(payload.wg?.slug || payload.wg) || null
  return {
    slug,
    title,
    type,
    wg,
    audience: allMembers ? 'all_members' : 'working_group',
    audienceWg: allMembers ? null : sessionWg,
    startsAt: new Date(startMs).toISOString(),
    endsAt: Number.isFinite(Date.parse(endsAt))
      ? new Date(endsAt).toISOString()
      : null,
    meetingUrl: meetingUrl && isWebUrl(meetingUrl) ? meetingUrl : null,
    actionUrl: `/calendar/${slug}`,
  }
}

export function plannedEventReminderJobs(event, now = new Date()) {
  if (!event) return []
  const startMs = Date.parse(event.startsAt)
  const nowMs = new Date(now).getTime()
  return EVENT_REMINDER_KINDS.flatMap((kind) => {
    const fireAt = new Date(startMs - EVENT_REMINDER_OFFSETS_MS[kind])
    if (fireAt.getTime() < nowMs - MISSED_JOB_GRACE_MS) return []
    return [
      {
        eventSlug: event.slug,
        kind,
        fireAt: fireAt.toISOString(),
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        eventTitle: event.title,
        meetingUrl: event.meetingUrl,
        actionUrl: event.actionUrl,
        audience: event.audience || 'all_members',
        audienceWg: event.audienceWg || null,
        dedupeBase: `event_reminder:${event.slug}:${kind}`,
      },
    ]
  })
}

function registerCopy(url) {
  if (!url) return { titleHint: '', bodyLine: '' }
  const zoom = /zoom\.us/i.test(url)
  return {
    titleHint: zoom ? ' (register on Zoom)' : ' (register)',
    bodyLine: zoom ? ` Register on Zoom: ${url}` : ` Register: ${url}`,
  }
}

export function eventReminderCopy(job, { timezone = 'UTC' } = {}) {
  const when = formatEventWhen(job.startsAt, timezone)
  const title = job.eventTitle
  const { titleHint, bodyLine } = registerCopy(job.meetingUrl)
  if (job.kind === 'tomorrow') {
    const utcTime = hm(job.startsAt, 'UTC')
    return {
      title: `Tomorrow: ${title}, ${utcTime} UTC${titleHint}`.slice(0, 160),
      body: `${when}.${bodyLine}`.trim(),
      actionLabel: 'Open the event',
      priority: 'normal',
    }
  }
  if (job.kind === 'one_hour') {
    const utcTime = hm(job.startsAt, 'UTC')
    return {
      title: `In 1 hour: ${title}, ${utcTime} UTC`.slice(0, 160),
      body: `${when}. The call starts in about an hour.${bodyLine}`.trim(),
      actionLabel: 'Open the event',
      priority: 'urgent',
    }
  }
  return {
    title: `Happening now: ${title}`.slice(0, 160),
    body: `${when}. This call is happening now.${bodyLine}`.trim(),
    actionLabel: 'Join the call',
    priority: 'urgent',
  }
}

function rowView(row) {
  if (!row) return null
  return {
    id: row.id,
    eventSlug: row.event_slug,
    kind: row.kind,
    fireAt: row.fire_at,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    eventTitle: row.event_title,
    meetingUrl: row.meeting_url,
    actionUrl: row.action_url,
    audience: row.audience,
    audienceWg: row.audience_wg ?? null,
    status: row.status,
    dedupeBase: row.dedupe_base,
    recipientCount: row.recipient_count,
    inboxCount: row.inbox_count,
    pushCount: row.push_count,
    lastError: row.last_error,
    createdAt: row.created_at,
    claimedAt: row.claimed_at,
    finishedAt: row.finished_at,
  }
}

/**
 * Create or refresh scheduled jobs for published constituency calls
 * and events marked remindAllMembers.
 * Missed windows are skipped. Running and delivered rows stay untouched.
 */
/** Event slug → working group for every live Contact Point session. */
export async function liveSessionGroups() {
  const pool = getPool()
  const map = new Map()
  if (!pool) return map
  try {
    const { rows } = await pool.query(
      `SELECT event_slug, wg_slug FROM cp_sessions WHERE status='published'`,
    )
    for (const row of rows) map.set(row.event_slug, row.wg_slug)
  } catch (error) {
    // Before migration 060 there are no sessions.
    if (error.code !== '42P01') throw error
  }
  return map
}

export async function ensureEventReminderJobs({
  publications,
  now = new Date(),
  wgSessions,
} = {}) {
  const pool = getPool()
  if (!pool) return { created: 0, skipped: 'database_required' }
  // Only reconcile a successfully loaded, complete snapshot. An empty
  // snapshot is valid when the last reminder was withdrawn.
  if (!Array.isArray(publications))
    throw new TypeError('A publications snapshot is required.')
  const sessions = wgSessions || (await liveSessionGroups())
  const live = new Map()
  for (const item of publications) {
    const event = remindableEvent(item, { wgSessions: sessions })
    if (event) live.set(event.slug, event)
  }
  const planned = [...live.values()].flatMap((event) =>
    plannedEventReminderJobs(event, now),
  )
  let created = 0
  for (const job of planned) {
    const result = await pool.query(
      `INSERT INTO event_notification_jobs(
         event_slug,kind,fire_at,starts_at,ends_at,event_title,meeting_url,
         action_url,audience,dedupe_base,status
         ,audience_wg
       )
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$10,$9,'scheduled',$11)
       ON CONFLICT (event_slug, kind)
       DO UPDATE SET
         status='scheduled', finished_at=NULL,last_error=NULL,
         fire_at=EXCLUDED.fire_at,
         starts_at=EXCLUDED.starts_at,
         ends_at=EXCLUDED.ends_at,
         event_title=EXCLUDED.event_title,
         meeting_url=EXCLUDED.meeting_url,
         action_url=EXCLUDED.action_url,
         audience=EXCLUDED.audience,
         audience_wg=EXCLUDED.audience_wg
       WHERE event_notification_jobs.status='scheduled'
          OR (event_notification_jobs.status='cancelled' AND event_notification_jobs.last_error IN (
            'Reminder time has passed after a reschedule.',
            'Event no longer has published reminders.'
          ))
       RETURNING (xmax = 0) AS inserted`,
      [
        job.eventSlug,
        job.kind,
        job.fireAt,
        job.startsAt,
        job.endsAt,
        job.eventTitle,
        job.meetingUrl,
        job.actionUrl,
        job.dedupeBase,
        job.audience,
        job.audienceWg,
      ],
    )
    if (result.rows[0]?.inserted) created += 1
  }
  const slugs = [...live.keys()]
  let cancelled = 0
  // A rescheduled event may no longer need a reminder kind (for example the
  // day-before reminder once the event moves to later today).
  for (const slug of slugs) {
    const kinds = planned
      .filter((job) => job.eventSlug === slug)
      .map((job) => job.kind)
    const stale = await pool.query(
      `UPDATE event_notification_jobs
          SET status='cancelled', finished_at=now(),
              last_error='Reminder time has passed after a reschedule.'
        WHERE status='scheduled' AND event_slug=$1 AND kind <> ALL($2::text[])
        RETURNING id`,
      [slug, kinds],
    )
    cancelled += stale.rowCount
  }
  const gone = await pool.query(
    `UPDATE event_notification_jobs
          SET status='cancelled', finished_at=now(),
              last_error='Event no longer has published reminders.'
        WHERE status='scheduled'
          AND event_slug <> ALL($1::text[])
        RETURNING id`,
    [slugs],
  )
  cancelled += gone.rowCount
  return { created, planned: planned.length, cancelled }
}

export async function cancelEventReminderJobs({ eventSlug } = {}) {
  const pool = getPool()
  if (!pool) return { cancelled: 0 }
  const result = eventSlug
    ? await pool.query(
        `UPDATE event_notification_jobs
            SET status='cancelled', finished_at=now(), last_error='Cancelled.'
          WHERE status='scheduled' AND event_slug=$1
          RETURNING id`,
        [eventSlug],
      )
    : await pool.query(
        `UPDATE event_notification_jobs
            SET status='cancelled', finished_at=now(), last_error='Cancelled.'
          WHERE status='scheduled'
          RETURNING id`,
      )
  return { cancelled: result.rowCount, ids: result.rows.map((row) => row.id) }
}

export async function listEventReminderJobs({
  eventSlug,
  status = 'scheduled',
} = {}) {
  const pool = getPool()
  if (!pool) return []
  const result = eventSlug
    ? await pool.query(
        `SELECT * FROM event_notification_jobs
          WHERE event_slug=$1 AND ($2::text IS NULL OR status=$2)
          ORDER BY fire_at, kind`,
        [eventSlug, status],
      )
    : await pool.query(
        `SELECT * FROM event_notification_jobs
          WHERE $1::text IS NULL OR status=$1
          ORDER BY fire_at, kind`,
        [status],
      )
  return result.rows.map(rowView)
}

async function timezonesFor(accountIds) {
  const pool = getPool()
  const map = new Map()
  if (!pool || !accountIds.length) return map
  const { rows } = await pool.query(
    `SELECT account_id, timezone FROM notification_settings
      WHERE account_id = ANY($1::uuid[])`,
    [accountIds],
  )
  for (const row of rows) map.set(String(row.account_id), row.timezone || 'UTC')
  return map
}

function groupByTimezone(accountIds, timezones) {
  const groups = new Map()
  for (const id of accountIds) {
    const tz = timezones.get(String(id)) || 'UTC'
    if (!groups.has(tz)) groups.set(tz, [])
    groups.get(tz).push(id)
  }
  return groups
}

async function finishJob(job, patch) {
  const pool = getPool()
  await pool.query(
    `UPDATE event_notification_jobs
        SET status=$2, finished_at=now(), recipient_count=$3,
            inbox_count=$4, push_count=$5, last_error=$6
      WHERE id=$1`,
    [
      job.id,
      patch.status,
      patch.recipientCount ?? 0,
      patch.inboxCount ?? 0,
      patch.pushCount ?? 0,
      patch.lastError || null,
    ],
  )
}

/**
 * Fan out any jobs whose fire time has arrived. Email is never queued.
 */
export async function runDueEventReminderJobs({
  now = new Date(),
  env = process.env,
} = {}) {
  const pool = getPool()
  if (!pool) return { processed: 0, skipped: 'database_required' }
  const client = await pool.connect()
  let jobs
  try {
    await client.query('BEGIN')
    const { rows } = await client.query(
      `WITH due AS (
         SELECT id FROM event_notification_jobs
          WHERE status='scheduled' AND fire_at <= $1
          ORDER BY fire_at, id
          FOR UPDATE SKIP LOCKED
       )
       UPDATE event_notification_jobs job
          SET status='running', claimed_at=now()
         FROM due
        WHERE job.id=due.id
        RETURNING job.*`,
      [new Date(now).toISOString()],
    )
    jobs = rows.map(rowView)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  const results = []
  for (const job of jobs) {
    try {
      const groupJob = job.audience === 'working_group'
      if (groupJob && !job.audienceWg)
        throw new Error('Working-group reminder has no group.')
      const recipients = groupJob
        ? await verifiedMemberIds({ wg: job.audienceWg })
        : await verifiedMemberIds()
      const timezones = await timezonesFor(recipients)
      const groups = groupByTimezone(recipients, timezones)
      let inbox = 0
      let push = 0
      for (const [timezone, ids] of groups) {
        const copy = eventReminderCopy(job, { timezone })
        const sent = await dispatchNotification(
          {
            recipients: ids,
            category: groupJob ? 'group_mail' : 'announcement',
            kind: `event_${job.kind}`,
            priority: copy.priority,
            title: copy.title,
            body: copy.body,
            scopeLabel: groupJob
              ? job.audienceWg === QA_GROUP.slug
                ? QA_GROUP.name
                : workingGroupLabel(job.audienceWg)
              : 'Constituency call',
            actionUrl: job.actionUrl,
            actionLabel: copy.actionLabel,
            sourceType: 'event',
            sourceId: job.eventSlug,
            dedupeBase: job.dedupeBase,
            expiresAt: job.endsAt || job.startsAt,
            channels: { inApp: true, push: true, email: false },
          },
          env,
        )
        inbox += sent?.created || 0
        push += sent?.push || 0
      }
      await finishJob(job, {
        status: 'done',
        recipientCount: recipients.length,
        inboxCount: inbox,
        pushCount: push,
      })
      results.push({
        id: job.id,
        kind: job.kind,
        eventSlug: job.eventSlug,
        recipients: recipients.length,
        inbox,
        push,
      })
    } catch (error) {
      await finishJob(job, {
        status: 'failed',
        lastError: error.message,
      })
      results.push({
        id: job.id,
        kind: job.kind,
        eventSlug: job.eventSlug,
        error: error.message,
      })
    }
  }
  return { processed: results.length, results }
}

export async function eventReminderAudienceCount() {
  const ids = await verifiedMemberIds()
  return ids.length
}
