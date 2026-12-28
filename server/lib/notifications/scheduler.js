import { filingMilestoneSlug, isFilingBlock } from '../calendarEntries.js'
import { workingGroupLabel } from '../../../shared/workingGroups.js'
import { QA_GROUP } from '../../../shared/cpSessions.js'
import { createHash } from 'node:crypto'
import { listContentPublications } from '../contentWorkflow.js'
import { appOrigin } from '../config.js'
import { getPool } from '../db.js'
import {
  joinedWorkingGroupSql,
  joinedWorkingGroups,
  joinedWorkingGroupsSql,
} from '../wgMembership.js'
import { listOpenFilings } from '../../../shared/unfcccFilings.js'
import { enqueueNotification } from './store.js'
import { ensureEventReminderJobs } from './eventReminders.js'
import { dispatchNotification } from './dispatcher.js'
import {
  bodyParticipantIds,
  claimAdministratorIds,
  contentReviewerIds,
  verifiedMemberIds,
} from './triggers.js'

function dayKey(now) {
  return new Date(now).toISOString().slice(0, 10)
}

function calendarDay(value) {
  if (value == null || value === '') return ''
  const text = String(value)
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/)
  if (match) return match[1]
  const at = new Date(value)
  if (!Number.isFinite(at.getTime())) return ''
  return at.toISOString().slice(0, 10)
}

/** Whole UTC days from today until a deadline. Empty when the date is missing. */
export function daysUntilCalendar(value, now) {
  const due = calendarDay(value)
  const today = calendarDay(now)
  if (!due || !today) return null
  return Math.round((Date.parse(due) - Date.parse(today)) / 86400000)
}

const REMINDER_DAYS = new Set([2, 7])

/**
 * Email is held only when delivery is explicitly off. A dev process with no
 * SMTP settings still queues, which is what the scheduler contract tests.
 */
export function emailQueueHeld(env = process.env) {
  const enabled = String(env.EMAIL_ENABLED ?? '').toLowerCase()
  if (enabled === 'false') return true
  if (env.NODE_ENV === 'production' && enabled !== 'true') return true
  return false
}

function dateLabel(value) {
  return new Intl.DateTimeFormat('en', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value))
}

function withinScope(item, interests) {
  return !item.wg_slug || interests.includes(item.wg_slug)
}

async function digestRecipients(client, now) {
  const { rows } = await client.query(
    `SELECT a.id, ${joinedWorkingGroupsSql('a')} AS wg_groups
     FROM hub_accounts a
     JOIN notification_settings s ON s.account_id=a.id
     JOIN notification_preferences p ON p.account_id=a.id
       AND p.channel='email' AND p.category='digest' AND p.enabled=true
     LEFT JOIN email_suppressions x ON x.account_id=a.id
     WHERE a.email_verified_at IS NOT NULL
       AND a.hub_access_status='active'
       AND a.membership_status NOT IN ('expired','terminated','rejected')
       AND x.account_id IS NULL
       AND s.digest_day=extract(dow FROM $1::timestamptz AT TIME ZONE 'UTC')::integer
       AND s.digest_hour_utc=extract(hour FROM $1::timestamptz AT TIME ZONE 'UTC')::integer`,
    [new Date(now).toISOString()],
  )
  return rows
}

// Read the same publication records as the site, freshly on each schedule run.
// Relative-date demo fixtures and the unused legacy tables must never send mail.
export function notificationContent(publications, now) {
  const timestamp = new Date(now).getTime()
  const events = [],
    announcements = [],
    deadlines = []
  for (const item of publications) {
    if (item.status !== 'published') continue
    const p = item.payload
    // Hidden QA test content never reaches digests or deadline mail.
    const group = p?.wg?.slug || p?.wg || null
    if (!p || group === QA_GROUP.slug || (group && typeof group !== 'string'))
      continue
    if (item.contentType === 'event') {
      if (isFilingBlock(item.contentKey || p.slug)) continue
      const starts = Date.parse(p.startsAt)
      if (starts >= timestamp && starts < timestamp + 7 * 86400000)
        events.push({
          title: p.title,
          starts_at: p.startsAt,
          wg_slug: group,
        })
    }
    if (item.contentType === 'announcement') {
      const published = Date.parse(item.publishedAt)
      if (published >= timestamp - 7 * 86400000 && published <= timestamp)
        announcements.push({
          title: p.title,
          published_at: item.publishedAt,
          wg_slug: group,
        })
      const due = Date.parse(p.ctaDeadlineAt)
      const days = Number.isFinite(due)
        ? Math.round(
            (Date.parse(dayKey(due)) - Date.parse(dayKey(now))) / 86400000,
          )
        : null
      if ([2, 7].includes(days))
        deadlines.push({
          id: item.contentKey,
          title: p.title,
          due_at: p.ctaDeadlineAt,
          wg_slug: group,
        })
    }
  }
  events.sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
  announcements.sort(
    (a, b) => Date.parse(b.published_at) - Date.parse(a.published_at),
  )
  deadlines.sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))
  return { events, announcements, deadlines }
}

export function deadlineBatchKey(items, now) {
  const sources = items
    .map((item) => [item.id, item.due_at])
    .sort((a, b) => a[0].localeCompare(b[0]))
  return `${dayKey(now)}:${createHash('sha256').update(JSON.stringify(sources)).digest('hex').slice(0, 24)}`
}

function digestMessage(items, interests) {
  const scoped = {
    events: items.events.filter((item) => withinScope(item, interests)),
    announcements: items.announcements.filter((item) =>
      withinScope(item, interests),
    ),
  }
  const sections = []
  if (scoped.events.length) {
    sections.push(
      `Upcoming events\n${scoped.events
        .slice(0, 8)
        .map((item) => `• ${item.title} — ${dateLabel(item.starts_at)} UTC`)
        .join('\n')}`,
    )
  }
  if (scoped.announcements.length) {
    sections.push(
      `Recent announcements\n${scoped.announcements
        .slice(0, 6)
        .map((item) => `• ${item.title}`)
        .join('\n')}`,
    )
  }
  return sections.join('\n\n')
}

// Build the same snapshot the scheduler would use now. No recipient lookup,
// preference update, delivery, or outbox write belongs in this path.
export function digestPreview(publications, interests = [], now = new Date()) {
  const items = notificationContent(publications, now)
  return {
    generatedAt: now.toISOString(),
    groups: interests
      .filter((slug) => slug !== QA_GROUP.slug)
      .map(workingGroupLabel),
    message: digestMessage(items, interests),
  }
}

export async function previewForAccount(account) {
  return digestPreview(
    await listContentPublications(),
    await joinedWorkingGroups(getPool(), account.id),
  )
}

async function scheduleDigests(client, now, env, items) {
  const recipients = await digestRecipients(client, now)
  let queued = 0
  for (const account of recipients) {
    const message = digestMessage(items, account.wg_groups || [])
    if (!message) continue
    const result = await enqueueNotification({
      accountId: account.id,
      category: 'digest',
      templateKey: 'digest',
      sourceType: 'digest',
      sourceId: dayKey(now),
      deduplicationKey: `digest:${account.id}:${dayKey(now)}`,
      payload: {
        title: 'Your weekly YOUNGO Hub digest',
        expiresAt: new Date(
          new Date(now).getTime() + 7 * 86400000,
        ).toISOString(),
        message,
        actionUrl: `${appOrigin(env)}/`,
        actionLabel: 'Open your Hub',
      },
    })
    if (result.created) queued += 1
  }
  return queued
}

async function deadlineRecipients(client, wgSlugs, hasGlobal) {
  const { rows } = await client.query(
    `SELECT DISTINCT a.id, ${joinedWorkingGroupsSql('a')} AS wg_groups
     FROM hub_accounts a
     JOIN notification_preferences p ON p.account_id=a.id
       AND p.channel='email' AND p.category='deadline' AND p.enabled=true
     LEFT JOIN email_suppressions x ON x.account_id=a.id
     WHERE a.email_verified_at IS NOT NULL
       AND a.hub_access_status='active'
       AND a.membership_status NOT IN ('expired','terminated','rejected')
       AND x.account_id IS NULL
       AND ($2::boolean OR $1::text[] = '{}'::text[] OR ${joinedWorkingGroupSql('a', '$1')})`,
    [wgSlugs, hasGlobal],
  )
  return rows
}

async function scheduleDeadlines(client, now, env, items) {
  if (!items.length) return 0
  const scopedSlugs = [
    ...new Set(items.map((item) => item.wg_slug).filter(Boolean)),
  ]
  const recipients = await deadlineRecipients(
    client,
    scopedSlugs,
    items.some((item) => !item.wg_slug),
  )
  let queued = 0
  for (const account of recipients) {
    const interests = account.wg_groups || []
    const scoped = items.filter((item) => withinScope(item, interests))
    if (!scoped.length) continue
    const message = scoped
      .map((item) => `• ${item.title} — ${dateLabel(item.due_at)} UTC`)
      .join('\n')
    const result = await enqueueNotification({
      accountId: account.id,
      category: 'deadline',
      templateKey: 'deadline',
      sourceType: 'deadline_batch',
      sourceId: deadlineBatchKey(scoped, now),
      deduplicationKey: `deadline:${account.id}:${deadlineBatchKey(scoped, now)}`,
      payload: {
        title:
          scoped.length === 1
            ? `Deadline reminder: ${scoped[0].title}`
            : `${scoped.length} YOUNGO deadlines are approaching`,
        message,
        actionUrl: `${appOrigin(env)}/`,
        actionLabel: 'Review deadlines',
        expiresAt: new Date(
          Math.min(...scoped.map((item) => Date.parse(item.due_at))),
        ).toISOString(),
      },
    })
    if (result.created) queued += 1
  }
  return queued
}

// Keep deployed seven-day keys. Prior versions used the same key for
// both windows, so exclude any legacy two-day deliveries from today's run.
export function reminderWindowKey(base, days) {
  return days === 2 ? base + ':2d' : base
}
async function windowReminder(event, days, now, env) {
  const base = event.dedupeBase
  let recipients = event.recipients
  if (days === 2 && recipients.length) {
    const keys = recipients.map((id) => base + ':' + id)
    const { rows } = await getPool().query(
      `SELECT deduplication_key FROM member_notifications
        WHERE deduplication_key=ANY($1::text[]) AND created_at >= $2`,
      [keys, dayKey(now) + 'T00:00:00Z'],
    )
    const delivered = new Set(rows.map((row) => row.deduplication_key))
    recipients = recipients.filter((id) => !delivered.has(base + ':' + id))
  }
  return remind(
    { ...event, recipients, dedupeBase: reminderWindowKey(base, days) },
    env,
  )
}

async function remind(event, env) {
  if (!event) return
  try {
    await dispatchNotification({ ...event, channels: { email: false } }, env)
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: 'notification_reminder_failed',
        message: error.message,
      }),
    )
  }
}

async function scheduleInboxReminders(now, env, content) {
  const pool = getPool()
  if (!pool) return
  const ready = await pool.query(
    `SELECT to_regclass('public.member_notifications') AS rel`,
  )
  if (!ready.rows[0]?.rel) return
  const today = calendarDay(now)

  for (const item of content.deadlines) {
    const days = daysUntilCalendar(item.due_at, now)
    await windowReminder(
      {
        recipients: await verifiedMemberIds({ wg: item.wg_slug }),
        category: 'deadline',
        priority: days === 2 ? 'urgent' : 'normal',
        kind: 'deadline_reminder',
        title: `Deadline in ${days} days: ${item.title}`.slice(0, 160),
        body: '',
        scopeLabel: 'Announcement',
        actionUrl: '/',
        actionLabel: 'Review deadlines',
        sourceType: 'announcement',
        sourceId: item.id,
        dedupeBase: `deadline_reminder:${item.id}:${calendarDay(item.due_at)}`,
        expiresAt: item.due_at,
      },
      days,
      now,
      env,
    )
  }

  for (const filing of listOpenFilings([], now)) {
    const marks = [
      ['portal', filing.deadlineAt, 'Portal close'],
      ['draft', filing.draftDueAt, 'Draft due'],
    ]
    for (const [kind, at, label] of marks) {
      if (!at?.includes('T')) continue
      const days = daysUntilCalendar(at, now)
      if (!REMINDER_DAYS.has(days)) continue
      await windowReminder(
        {
          recipients: await verifiedMemberIds({ wg: filing.wg?.slug || null }),
          category: 'deadline',
          priority: days === 2 ? 'urgent' : 'normal',
          kind: 'filing_reminder',
          title: `${label} in ${days} days: ${filing.title}`.slice(0, 160),
          body: filing.summary || '',
          scopeLabel: filing.owner || 'Submissions',
          actionUrl: '/calendar/' + filingMilestoneSlug(filing.slug, kind),
          actionLabel: 'Open the filing',
          sourceType: 'unfccc_filing',
          sourceId: filing.slug,
          dedupeBase: `filing:${kind}:${filing.slug}:${calendarDay(at)}`,
          expiresAt: at,
        },
        days,
        now,
        env,
      )
    }
  }

  const windowStart = new Date(`${today}T00:00:00.000Z`)
  const windowEnd = new Date(windowStart.getTime() + 8 * 86400000)
  const remindOwned = async (sql, params, build) => {
    try {
      const { rows } = await pool.query(sql, params)
      for (const row of rows) {
        const days = daysUntilCalendar(
          row.due_at || row.due_on || row.deadline_at || row.closes_on,
          now,
        )
        if (!REMINDER_DAYS.has(days)) continue
        await windowReminder(await build(row, days), days, now, env)
      }
    } catch (error) {
      if (error.code !== '42P01') {
        console.warn(
          JSON.stringify({
            event: 'notification_reminder_failed',
            message: error.message,
          }),
        )
      }
    }
  }

  await remindOwned(
    `SELECT a.id, a.title, a.owner_account_id, a.due_on, m.title AS meeting_title
       FROM meeting_actions a
       JOIN meetings m ON m.id = a.meeting_id
      WHERE a.status = 'open' AND m.status = 'filed'
        AND a.owner_account_id IS NOT NULL
        AND a.due_on >= $1::date AND a.due_on < $2::date`,
    [today, calendarDay(windowEnd)],
    (row, days) => ({
      recipients: [row.owner_account_id],
      category: 'action_point',
      priority: days === 2 ? 'urgent' : 'normal',
      kind: 'meeting_action_due',
      title: `Action due in ${days} days: ${row.title}`.slice(0, 160),
      body: row.meeting_title || '',
      scopeLabel: 'Meetings',
      actionUrl: '/meetings',
      actionLabel: 'Open meetings',
      sourceType: 'meeting_action',
      sourceId: row.id,
      dedupeBase: `meeting_action_due:${row.id}:${calendarDay(row.due_on)}`,
      expiresAt: row.due_on,
    }),
  )

  await remindOwned(
    `SELECT t.id, t.title, t.owner_id, t.due_at, b.name AS body_name
       FROM platform_tasks t
       JOIN platform_bodies b ON b.id = t.body_id
      WHERE t.status <> 'done' AND t.owner_id IS NOT NULL
        AND t.due_at >= $1 AND t.due_at < $2`,
    [windowStart.toISOString(), windowEnd.toISOString()],
    (row, days) => ({
      recipients: [row.owner_id],
      category: 'action_point',
      priority: days === 2 ? 'urgent' : 'normal',
      kind: 'task_due',
      title: `Task due in ${days} days: ${row.title}`.slice(0, 160),
      body: '',
      scopeLabel: row.body_name || 'Work & follow-up',
      actionUrl: '/work',
      actionLabel: 'Open your tasks',
      sourceType: 'platform_task',
      sourceId: row.id,
      dedupeBase: `task_due:${row.id}:${calendarDay(row.due_at)}`,
      expiresAt: row.due_at,
    }),
  )

  await remindOwned(
    `SELECT d.id, d.title, d.stage, d.deadline_at, d.body_id, d.version, d.process,
            b.name AS body_name
       FROM platform_decisions d
       JOIN platform_bodies b ON b.id = d.body_id
      WHERE d.stage IN ('consultation','decision','voting')
        AND d.deadline_at >= $1 AND d.deadline_at < $2`,
    [windowStart.toISOString(), windowEnd.toISOString()],
    async (row, days) => ({
      recipients: await bodyParticipantIds(row.body_id),
      category: 'deadline',
      priority: row.process === 'snap' || days === 2 ? 'urgent' : 'normal',
      kind: 'decision_due',
      title: `Decision closes in ${days} days: ${row.title}`.slice(0, 160),
      body: '',
      scopeLabel: row.body_name || 'Decisions',
      actionUrl: `/council/${row.id}`,
      actionLabel: 'Open the decision',
      sourceType: 'platform_decision',
      sourceId: row.id,
      dedupeBase: `decision_due:${row.id}:${row.stage}:${calendarDay(row.deadline_at)}`,
      expiresAt: row.deadline_at,
    }),
  )

  try {
    const waiting = await pool.query(
      `SELECT id, content_type, content_key, payload, version, created_by
         FROM hub_content_revisions
        WHERE status = 'in_review'
          AND submitted_at < now() - interval '24 hours'`,
    )
    const reviewers = waiting.rows.length ? await contentReviewerIds() : []
    for (const row of waiting.rows) {
      const title = row.payload?.title || row.content_key
      await remind(
        {
          recipients: reviewers.filter((id) => id !== String(row.created_by)),
          category: 'action_point',
          kind: 'review_waiting',
          title: `Still waiting for review: ${title}`.slice(0, 160),
          body: `A ${row.content_type} draft has been in review for more than a day.`,
          scopeLabel: 'Content studio',
          actionUrl: '/staff/content',
          actionLabel: 'Open review queue',
          sourceType: 'content_revision',
          sourceId: row.id,
          dedupeBase: `review_waiting:${row.id}:${today}`,
        },
        env,
      )
    }
  } catch (error) {
    if (error.code !== '42P01') {
      console.warn(
        JSON.stringify({
          event: 'notification_reminder_failed',
          message: error.message,
        }),
      )
    }
  }

  try {
    const rounds = await pool.query(
      `SELECT id, role_title, body_label, closes_on
         FROM selection_rounds
        WHERE status = 'open' AND published = true AND closes_on IS NOT NULL
          AND closes_on >= $1::date AND closes_on < $2::date`,
      [today, calendarDay(windowEnd)],
    )
    const members = rounds.rows.length ? await verifiedMemberIds() : []
    for (const row of rounds.rows) {
      const days = daysUntilCalendar(row.closes_on, now)
      if (!REMINDER_DAYS.has(days)) continue
      await windowReminder(
        {
          recipients: members,
          category: 'deadline',
          priority: days === 2 ? 'urgent' : 'normal',
          kind: 'selection_due',
          title: `Applications close in ${days} days: ${row.role_title}`.slice(
            0,
            160,
          ),
          body: '',
          scopeLabel: row.body_label || 'Selections',
          actionUrl: '/about/representation',
          actionLabel: 'See the selection',
          sourceType: 'selection_round',
          sourceId: row.id,
          dedupeBase: `selection_due:${row.id}:${calendarDay(row.closes_on)}`,
          expiresAt: row.closes_on,
        },
        days,
        now,
        env,
      )
    }
  } catch (error) {
    if (error.code !== '42P01') {
      console.warn(
        JSON.stringify({
          event: 'notification_reminder_failed',
          message: error.message,
        }),
      )
    }
  }

  try {
    const claims = await pool.query(
      `SELECT id, title, body_label
         FROM constituency_role_claims
        WHERE status = 'claimed'
          AND created_at < now() - interval '24 hours'`,
    )
    if (claims.rows.length) {
      const admins = await claimAdministratorIds()
      for (const row of claims.rows) {
        await remind(
          {
            recipients: admins,
            category: 'action_point',
            kind: 'role_claim_waiting',
            title: `Role claim still open: ${row.title}`.slice(0, 160),
            body: row.body_label || '',
            scopeLabel: 'Representation',
            actionUrl: '/role',
            actionLabel: 'Review claim',
            sourceType: 'role_claim',
            sourceId: row.id,
            dedupeBase: `claim_waiting:${row.id}:${today}`,
          },
          env,
        )
      }
    }
  } catch (error) {
    if (error.code !== '42P01') {
      console.warn(
        JSON.stringify({
          event: 'notification_reminder_failed',
          message: error.message,
        }),
      )
    }
  }
}

export async function scheduleDueNotifications({
  now = new Date(),
  env = process.env,
} = {}) {
  const pool = getPool()
  if (!pool) return { digest: 0, deadline: 0, skipped: 'database_required' }
  const client = await pool.connect()
  let locked = false
  try {
    const lock = await client.query(
      `SELECT pg_try_advisory_lock(hashtext('youngo-email-scheduler')) AS locked`,
    )
    locked = Boolean(lock.rows[0]?.locked)
    if (!locked) return { digest: 0, deadline: 0, skipped: 'lock_busy' }
    const publications = await listContentPublications()
    const content = notificationContent(publications, now)
    // Held email must not pile up and burst the day SMTP is switched on.
    // In-app and device reminders still run.
    const held = emailQueueHeld(env)
    const result = {
      digest: held ? 0 : await scheduleDigests(client, now, env, content),
      deadline: held
        ? 0
        : await scheduleDeadlines(client, now, env, content.deadlines),
    }
    await scheduleInboxReminders(now, env, content)
    await ensureEventReminderJobs({
      publications,
      now,
    })
    return result
  } finally {
    if (locked) {
      await client.query(
        `SELECT pg_advisory_unlock(hashtext('youngo-email-scheduler'))`,
      )
    }
    client.release()
  }
}
