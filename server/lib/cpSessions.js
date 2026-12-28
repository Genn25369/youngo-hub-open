// Working-group sessions published by Contact Points.
//
// A Contact Point publishes a session for a group they are assigned to. The
// session becomes a calendar event plus an unpinned announcement (Home notice
// and group news), the group gets an email, an in-app notice and push, and
// working-group reminders are scheduled. Two things stay with staff:
// register links outside the allowlist (the session is held until approved),
// and reaching every member (an explicit request staff approve).
import { randomBytes } from 'node:crypto'
import { getPool } from './db.js'
import { appOrigin } from './config.js'
import { recordAudit } from './audit.js'
import {
  listContentPublications,
  publishDirectContent,
  unpublishDirectContent,
} from './contentWorkflow.js'
import { contentGroupSlugs, groupName } from './store.js'
import { removePosterByUrl } from './media.js'
import { dispatchNotification } from './notifications/dispatcher.js'
import { linkTextToPlain } from '../../shared/linkText.js'
import {
  cancelEventReminderJobs,
  ensureEventReminderJobs,
} from './notifications/eventReminders.js'
import {
  contentReviewerIds,
  verifiedMemberIds,
} from './notifications/triggers.js'
import { enqueueNotification } from './notifications/store.js'
import { emailConfigured } from './notifications/config.js'
import {
  cleanLayout,
  composeSessionText,
  whenLine,
} from '../../shared/sessionLayout.js'
import {
  GROUP_EMAILS_PER_DAY,
  SESSIONS_PER_DAY,
  isHubPosterPath,
  registerLinkStatus,
  zonedTimeToUtc,
  formatUtcRange,
  localHint,
  slugify,
  utcToZoned,
  validateSessionInput,
} from '../../shared/cpSessions.js'

export function sessionError(status, code, message, fields = null) {
  return Object.assign(new Error(message), {
    status,
    code,
    ...(fields ? { fields } : {}),
  })
}

function requirePool() {
  const pool = getPool()
  if (!pool)
    throw sessionError(
      503,
      'storage_unavailable',
      'Sessions need the Hub database.',
    )
  return pool
}

export function sessionView(row) {
  if (!row) return null
  const zoned = utcToZoned(
    new Date(row.starts_at).toISOString(),
    row.time_zone,
  ) || { date: '', time: '' }
  return {
    id: row.id,
    wg: row.wg_slug,
    groupName: groupName(row.wg_slug) || row.wg_slug,
    title: row.title,
    description: row.description || '',
    layout: row.layout || null,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    timeZone: row.time_zone,
    date: zoned.date,
    time: zoned.time,
    durationMinutes: row.duration_minutes,
    registerUrl: row.register_url,
    registerHost: row.register_host,
    linkAllowlisted: row.link_allowlisted,
    imageUrl: row.image_url || null,
    status: row.status,
    notifyEveryone: row.notify_everyone,
    eventSlug: row.event_slug,
    announcementSlug: row.announcement_slug,
    eventUrl: `/calendar/${row.event_slug}`,
    version: row.version,
    createdBy: row.created_by,
    createdByName: row.creator_name || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    reviewNote: row.review_note || null,
    closeReason: row.close_reason || null,
    closedAt: row.closed_at || null,
    groupEmail: {
      at: row.group_email_at || null,
      queued: row.group_email_queued ?? null,
      skipped: row.group_email_skipped || null,
    },
  }
}

const SELECT_SESSION = `SELECT s.*, a.name AS creator_name
  FROM cp_sessions s LEFT JOIN hub_accounts a ON a.id=s.created_by`

export async function getSessionRow(id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) return null
  const pool = requirePool()
  const { rows } = await pool.query(`${SELECT_SESSION} WHERE s.id=$1`, [id])
  return rows[0] || null
}

export async function listGroupSessions(wg) {
  const pool = requirePool()
  const { rows } = await pool.query(
    `${SELECT_SESSION} WHERE s.wg_slug=$1
      ORDER BY (s.status IN ('published','pending_review')) DESC, s.starts_at DESC
      LIMIT 100`,
    [wg],
  )
  return rows.map(sessionView)
}

export async function listStaffSessions() {
  const pool = requirePool()
  const { rows } = await pool.query(
    `${SELECT_SESSION}
      ORDER BY (s.status='pending_review' OR s.notify_everyone='requested') DESC,
               s.created_at DESC
      LIMIT 200`,
  )
  return rows.map(sessionView)
}

async function uniqueSlug(pool, base) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const slug =
      attempt === 0 ? base : `${base}-${randomBytes(2).toString('hex')}`
    const { rowCount } = await pool.query(
      `SELECT 1 FROM cp_sessions WHERE event_slug=$1 OR announcement_slug=$1 OR event_slug=$2
       UNION ALL
       SELECT 1 FROM hub_content_publications WHERE content_key IN ($1,$2)`,
      [slug, `${slug}-invitation`],
    )
    if (!rowCount) return slug
  }
  throw sessionError(409, 'conflict', 'Could not name this session. Retry.')
}

function absolute(path) {
  if (!path) return null
  if (/^https:\/\//.test(path)) return path
  return `${appOrigin()}${path}`
}

function eventPayload(row, { remindAllMembers = false } = {}) {
  return {
    title: row.title,
    type: 'wg_call',
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    description: composeSessionText({
      layout: row.layout,
      extras: row.description,
    }),
    wg: row.wg_slug,
    meetingUrl: row.register_url,
    recordingUrl: '',
    imageUrl: row.image_url || '',
    remindAllMembers,
  }
}

function announcementPayload(row) {
  const startsAt = new Date(row.starts_at).toISOString()
  const endsAt = new Date(row.ends_at).toISOString()
  const body = row.layout
    ? composeSessionText({
        layout: row.layout,
        extras: row.description,
        when: whenLine(startsAt, endsAt),
      })
    : [
        `${groupName(row.wg_slug) || 'Working group'} session · ${formatUtcRange(startsAt, endsAt)}.`,
        row.description,
      ]
        .filter(Boolean)
        .join('\n\n')
  return {
    title: row.title,
    body: body.slice(0, 4000),
    pinned: false,
    ctaUrl: row.register_url,
    ctaLabel: 'Register to join',
    ctaDeadlineAt: endsAt,
    wg: row.wg_slug,
    imageUrl: row.image_url || '',
  }
}

async function syncReminders() {
  const publications = await listContentPublications()
  return ensureEventReminderJobs({ publications })
}

async function publishContent(row, actorId) {
  const groupSlugs = contentGroupSlugs()
  await publishDirectContent({
    contentType: 'event',
    slug: row.event_slug,
    payload: eventPayload(row, {
      remindAllMembers: row.notify_everyone === 'approved',
    }),
    actorId,
    groupSlugs,
  })
  await publishDirectContent({
    contentType: 'announcement',
    slug: row.announcement_slug,
    payload: announcementPayload(row),
    actorId,
    groupSlugs,
  })
}

async function timezonesFor(pool, ids) {
  const map = new Map()
  if (!ids.length) return map
  const { rows } = await pool.query(
    `SELECT account_id, timezone FROM notification_settings
      WHERE account_id = ANY($1::uuid[])`,
    [ids],
  )
  for (const row of rows) map.set(String(row.account_id), row.timezone)
  return map
}

/**
 * Queue the group email, at most GROUP_EMAILS_PER_DAY per group in 24 hours.
 * Delivery honours each member's verified address, email preference for
 * working-group mail, suppressions, unsubscribe and frequency caps.
 */
/** Template fields as the email template reads them (no key may contain "session"). */
export function emailLayout(row) {
  const l = row.layout
  if (!l) return {}
  return {
    hook: l.hook || '',
    intro: l.intro || '',
    agenda: (l.agenda || []).map((a) => ({
      emoji: a.emoji || '',
      text: a.text,
    })),
    closing: l.closing || '',
    signOff: l.signOff || '',
  }
}

async function queueGroupEmail(pool, row, recipients) {
  if (!emailConfigured()) {
    await pool.query(
      `UPDATE cp_sessions SET group_email_skipped='email_not_configured' WHERE id=$1`,
      [row.id],
    )
    return { queued: 0, skipped: 'email_not_configured' }
  }
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `cp-session-email:${row.wg_slug}`,
    ])
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM cp_sessions
        WHERE wg_slug=$1 AND group_email_at > now() - interval '24 hours'
          AND group_email_queued > 0 AND id<>$2`,
      [row.wg_slug, row.id],
    )
    if (rows[0].n >= GROUP_EMAILS_PER_DAY) {
      await client.query(
        `UPDATE cp_sessions SET group_email_skipped='rate_limited' WHERE id=$1`,
        [row.id],
      )
      await client.query('COMMIT')
      return { queued: 0, skipped: 'rate_limited' }
    }
    const startsAt = new Date(row.starts_at).toISOString()
    const endsAt = new Date(row.ends_at).toISOString()
    const zones = await timezonesFor(client, recipients)
    const base = {
      title: row.title,
      groupName: groupName(row.wg_slug) || row.wg_slug,
      whenUtc: formatUtcRange(startsAt, endsAt),
      description: linkTextToPlain(row.description || ''),
      ...emailLayout(row),
      imageUrl: absolute(row.image_url),
      registerUrl: row.register_url,
      actionUrl: absolute(`/calendar/${row.event_slug}`),
      expiresAt: startsAt,
    }
    let queued = 0
    for (const accountId of recipients) {
      const zone = zones.get(String(accountId))
      const hint = zone ? localHint(startsAt, zone) : ''
      const result = await enqueueNotification({
        accountId,
        category: 'group_mail',
        templateKey: 'wg_session',
        sourceType: 'cp_session',
        sourceId: row.id,
        deduplicationKey: `cp_session:${row.id}:${accountId}`,
        payload: { ...base, localHint: hint ? `Your time: ${hint}` : '' },
        client,
      })
      if (result.created) queued += 1
    }
    await client.query(
      `UPDATE cp_sessions SET group_email_at=now(), group_email_queued=$2,
              group_email_skipped=NULL WHERE id=$1`,
      [row.id, queued],
    )
    await client.query('COMMIT')
    return { queued, skipped: null }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

// The Contact Point who posted the session already knows about it.
async function groupRecipients(row) {
  const ids = await verifiedMemberIds({ wg: row.wg_slug })
  return ids.filter((id) => String(id) !== String(row.created_by))
}

async function notifyGroup(row, event, { channels } = {}) {
  const recipients = await groupRecipients(row)
  return dispatchNotification({
    recipients,
    category: 'group_mail',
    scopeLabel: (groupName(row.wg_slug) || row.wg_slug).slice(0, 80),
    actionUrl: `/calendar/${row.event_slug}`,
    sourceType: 'cp_session',
    sourceId: row.id,
    channels: channels || { inApp: true, push: true, email: false },
    ...event,
  })
}

async function notifyStaff(row, { title, body, dedupe }) {
  const recipients = await contentReviewerIds()
  return dispatchNotification({
    recipients,
    category: 'action_point',
    kind: 'cp_session_review',
    priority: 'normal',
    title: title.slice(0, 160),
    body: body.slice(0, 900),
    scopeLabel: 'Session requests',
    actionUrl: `/staff/sessions?session=${row.id}`,
    actionLabel: 'Review',
    sourceType: 'cp_session',
    sourceId: row.id,
    dedupeBase: `cp_session:${row.id}:${dedupe}`,
    channels: { inApp: true, push: true, email: false },
  })
}

async function notifyAuthor(row, { title, body, dedupe }) {
  return dispatchNotification({
    recipients: [row.created_by],
    category: 'action_point',
    kind: 'cp_session_decision',
    priority: 'normal',
    title: title.slice(0, 160),
    body: body.slice(0, 900),
    scopeLabel: (groupName(row.wg_slug) || row.wg_slug).slice(0, 80),
    actionUrl: `/cp/${row.wg_slug}`,
    actionLabel: 'Open your sessions',
    sourceType: 'cp_session',
    sourceId: row.id,
    dedupeBase: `cp_session:${row.id}:${dedupe}`,
    channels: { inApp: true, push: true, email: false },
  })
}

/** Publish a stored session: content, group notices, email, reminders. */
async function goLive(row, actorId) {
  const pool = requirePool()
  await publishContent(row, actorId)
  const updated = (
    await pool.query(
      `UPDATE cp_sessions SET status='published', published_at=now(),
              published_by=$2, updated_at=now()
        WHERE id=$1 RETURNING *`,
      [row.id, actorId],
    )
  ).rows[0]
  await syncReminders()
  const recipients = await groupRecipients(updated)
  const when = formatUtcRange(
    new Date(row.starts_at).toISOString(),
    new Date(row.ends_at).toISOString(),
  )
  const inApp = await notifyGroup(updated, {
    kind: 'cp_session_published',
    priority: 'normal',
    title: `New session: ${row.title}`.slice(0, 160),
    body: when,
    actionLabel: 'Open the session',
    dedupeBase: `cp_session:${row.id}:published`,
    expiresAt: new Date(row.ends_at).toISOString(),
  })
  let email
  try {
    email = await queueGroupEmail(pool, updated, recipients)
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: 'cp_session_email_failed',
        sessionId: row.id,
        message: error.message,
      }),
    )
    email = { queued: 0, skipped: 'queue_failed' }
    await pool.query(
      `UPDATE cp_sessions SET group_email_skipped='queue_failed' WHERE id=$1`,
      [row.id],
    )
  }
  return {
    row: await getSessionRow(row.id),
    reach: {
      members: recipients.length,
      inApp: inApp?.created || 0,
      push: inApp?.push || 0,
      emailQueued: email.queued,
      emailSkipped: email.skipped,
    },
  }
}

export async function createSession({ actor, wg, input, requestId, now }) {
  const pool = requirePool()
  if (!groupName(wg))
    throw sessionError(404, 'not_found', 'Unknown working group.')
  const check = validateSessionInput(input, {
    now,
    groupName: groupName(wg) || '',
  })
  if (!check.ok)
    throw sessionError(
      400,
      'validation',
      'Please correct the highlighted fields.',
      check.errors,
    )
  const v = check.value
  const recent = await pool.query(
    `SELECT count(*)::int AS n FROM cp_sessions
      WHERE wg_slug=$1 AND created_at > now() - interval '24 hours'`,
    [wg],
  )
  if (recent.rows[0].n >= SESSIONS_PER_DAY)
    throw sessionError(
      429,
      'rate_limited',
      `A group can post up to ${SESSIONS_PER_DAY} sessions in 24 hours. Try again later.`,
    )
  const day = v.startsAt.slice(0, 10).replaceAll('-', '')
  const slug = await uniqueSlug(
    pool,
    `${wg}-${slugify(v.title, 40)}-${day}`.slice(0, 90).replace(/-+$/, ''),
  )
  const row = (
    await pool.query(
      `INSERT INTO cp_sessions(
         wg_slug,event_slug,announcement_slug,title,description,starts_at,ends_at,
         time_zone,duration_minutes,register_url,register_host,link_allowlisted,
         image_url,status,notify_everyone,created_by,updated_by,layout
       ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'pending_review',$14,$15,$15,$16)
       RETURNING *`,
      [
        wg,
        slug,
        `${slug}-invitation`,
        v.title,
        v.description,
        v.startsAt,
        v.endsAt,
        v.timeZone,
        v.durationMinutes,
        v.registerUrl,
        v.registerHost,
        v.linkAllowlisted,
        v.imageUrl,
        v.notifyEveryone ? 'requested' : 'none',
        actor.id,
        v.layout,
      ],
    )
  ).rows[0]
  await recordAudit({
    actorId: actor.id,
    action: 'cp_session.created',
    targetType: 'cp_session',
    targetId: row.id,
    after: {
      wg,
      eventSlug: row.event_slug,
      title: row.title,
      startsAt: v.startsAt,
      registerHost: v.registerHost,
      linkAllowlisted: v.linkAllowlisted,
      notifyEveryone: row.notify_everyone,
    },
    requestId,
  })
  if (!v.linkAllowlisted) {
    await notifyStaff(row, {
      title: `Link check: ${row.title}`,
      body: `${groupName(wg)} wants to publish a session with a link on ${v.registerHost}. It stays unpublished until staff approve the link.`,
      dedupe: 'link_review',
    })
    await recordAudit({
      actorId: actor.id,
      action: 'cp_session.held_for_link_review',
      targetType: 'cp_session',
      targetId: row.id,
      after: { registerHost: v.registerHost },
      requestId,
    })
    return { session: sessionView(await getSessionRow(row.id)), reach: null }
  }
  const live = await goLive(row, actor.id)
  await recordAudit({
    actorId: actor.id,
    action: 'cp_session.published',
    targetType: 'cp_session',
    targetId: row.id,
    after: { eventSlug: row.event_slug, reach: live.reach },
    requestId,
  })
  if (row.notify_everyone === 'requested') await requestEveryoneReview(row)
  return { session: sessionView(live.row), reach: live.reach }
}

async function requestEveryoneReview(row) {
  await notifyStaff(row, {
    title: `Notify everyone? ${row.title}`,
    body: `${groupName(row.wg_slug)} asks to remind every YOUNGO member about this session (in-app and push, the day before, 1 hour before and at the start).`,
    dedupe: `everyone_review:${row.version}`,
  })
}

const OPEN = new Set(['published', 'pending_review'])

export async function updateSession({ actor, row, input, requestId, now }) {
  const pool = requirePool()
  if (!OPEN.has(row.status))
    throw sessionError(409, 'invalid_status', 'This session is closed.')
  const check = validateSessionInput(input, {
    now,
    groupName: groupName(row.wg_slug) || '',
  })
  if (!check.ok)
    throw sessionError(
      400,
      'validation',
      'Please correct the highlighted fields.',
      check.errors,
    )
  const v = check.value
  if (Number.isInteger(input.version) && input.version !== row.version)
    throw sessionError(
      409,
      'conflict',
      'Someone else changed this session. Reload and try again.',
    )
  const linkChanged = v.registerUrl !== row.register_url
  if (row.status === 'published' && linkChanged && !v.linkAllowlisted)
    throw sessionError(
      400,
      'link_needs_review',
      'Links on this site need a staff check before they go live. Use an allowed link, or cancel this session and post it again with the new link.',
      { registerUrl: 'This link needs a staff check.' },
    )
  let everyone = row.notify_everyone
  if (v.notifyEveryone && ['none', 'declined'].includes(everyone))
    everyone = 'requested'
  if (!v.notifyEveryone) everyone = 'none'
  const before = sessionView(row)
  const updated = (
    await pool.query(
      `UPDATE cp_sessions SET title=$2, description=$3, starts_at=$4, ends_at=$5,
              time_zone=$6, duration_minutes=$7, register_url=$8, register_host=$9,
              link_allowlisted=$10, image_url=$11, notify_everyone=$12,
              updated_by=$13, layout=$15, updated_at=now(), version=version+1
        WHERE id=$1 AND version=$14 RETURNING *`,
      [
        row.id,
        v.title,
        v.description,
        v.startsAt,
        v.endsAt,
        v.timeZone,
        v.durationMinutes,
        v.registerUrl,
        v.registerHost,
        row.status === 'published' ? true : v.linkAllowlisted,
        v.imageUrl,
        everyone,
        actor.id,
        row.version,
        v.layout,
      ],
    )
  ).rows[0]
  if (!updated)
    throw sessionError(
      409,
      'conflict',
      'Someone else changed this session. Reload and try again.',
    )
  const timeChanged =
    new Date(row.starts_at).getTime() !== new Date(v.startsAt).getTime() ||
    new Date(row.ends_at).getTime() !== new Date(v.endsAt).getTime()
  let reach = null
  if (row.status === 'published') {
    await publishContent(updated, actor.id)
    await syncReminders()
    if (timeChanged)
      await notifyGroup(updated, {
        kind: 'cp_session_rescheduled',
        priority: 'normal',
        title: `New time: ${updated.title}`.slice(0, 160),
        body: formatUtcRange(
          new Date(updated.starts_at).toISOString(),
          new Date(updated.ends_at).toISOString(),
        ),
        actionLabel: 'Open the session',
        dedupeBase: `cp_session:${row.id}:rescheduled:${updated.version}`,
        expiresAt: new Date(updated.ends_at).toISOString(),
        channels: { inApp: true, push: false, email: false },
      })
  } else if (v.linkAllowlisted) {
    // A held session whose link is now on the allowlist can go live.
    const live = await goLive(updated, actor.id)
    reach = live.reach
    await recordAudit({
      actorId: actor.id,
      action: 'cp_session.published',
      targetType: 'cp_session',
      targetId: row.id,
      after: { eventSlug: row.event_slug, reach },
      requestId,
    })
  }
  await recordAudit({
    actorId: actor.id,
    action: 'cp_session.updated',
    targetType: 'cp_session',
    targetId: row.id,
    before: {
      title: before.title,
      startsAt: before.startsAt,
      endsAt: before.endsAt,
      registerUrl: before.registerUrl,
      imageUrl: before.imageUrl,
      notifyEveryone: before.notifyEveryone,
    },
    after: {
      title: updated.title,
      startsAt: new Date(updated.starts_at).toISOString(),
      endsAt: new Date(updated.ends_at).toISOString(),
      registerUrl: updated.register_url,
      imageUrl: updated.image_url,
      notifyEveryone: updated.notify_everyone,
      timeChanged,
    },
    requestId,
  })
  const current = await getSessionRow(row.id)
  if (
    current.status === 'published' &&
    current.notify_everyone === 'requested' &&
    row.notify_everyone !== 'requested'
  )
    await requestEveryoneReview(current)
  return { session: sessionView(current), reach }
}

async function closeSession({ actor, row, status, reason }) {
  const pool = requirePool()
  if (!OPEN.has(row.status))
    throw sessionError(409, 'invalid_status', 'This session is already closed.')
  const wasLive = row.status === 'published'
  const updated = (
    await pool.query(
      `UPDATE cp_sessions SET status=$2, closed_at=now(), closed_by=$3,
              close_reason=$4, updated_at=now(), version=version+1
        WHERE id=$1 AND status IN ('published','pending_review') RETURNING *`,
      [row.id, status, actor.id, reason || null],
    )
  ).rows[0]
  if (!updated)
    throw sessionError(409, 'invalid_status', 'This session is already closed.')
  for (const [contentType, slug] of [
    ['event', row.event_slug],
    ['announcement', row.announcement_slug],
  ])
    await unpublishDirectContent({
      contentType,
      slug,
      actorId: actor.id,
      reason: reason || status,
    })
  const jobs = await cancelEventReminderJobs({ eventSlug: row.event_slug })
  const outbox = await pool.query(
    `UPDATE notification_outbox SET status='cancelled'
      WHERE source_type='cp_session' AND source_id=$1
        AND status IN ('queued','retry')`,
    [row.id],
  )
  return {
    updated,
    wasLive,
    cancelledJobs: jobs.cancelled,
    cancelledEmails: outbox.rowCount,
  }
}

export async function cancelSession({ actor, row, reason, requestId }) {
  const result = await closeSession({
    actor,
    row,
    status: 'cancelled',
    reason,
    requestId,
  })
  if (result.wasLive)
    await notifyGroup(result.updated, {
      kind: 'cp_session_cancelled',
      priority: 'normal',
      title: `Cancelled: ${row.title}`.slice(0, 160),
      body: reason
        ? String(reason).slice(0, 400)
        : 'This session will not take place.',
      actionUrl: `/groups/${row.wg_slug}`,
      actionLabel: 'Open the group',
      dedupeBase: `cp_session:${row.id}:cancelled`,
      channels: { inApp: true, push: false, email: false },
    })
  await recordAudit({
    actorId: actor.id,
    action: 'cp_session.cancelled',
    targetType: 'cp_session',
    targetId: row.id,
    after: {
      cancelledJobs: result.cancelledJobs,
      cancelledEmails: result.cancelledEmails,
      groupNotified: result.wasLive,
    },
    reason: reason || null,
    requestId,
  })
  return {
    session: sessionView(await getSessionRow(row.id)),
    cancelledJobs: result.cancelledJobs,
    cancelledEmails: result.cancelledEmails,
  }
}

export async function takeDownSession({ actor, row, reason, requestId }) {
  const result = await closeSession({
    actor,
    row,
    status: 'taken_down',
    reason,
    requestId,
  })
  if (row.image_url) await removePosterByUrl(row.image_url, actor.id)
  await notifyAuthor(row, {
    title: `Taken down: ${row.title}`,
    body: `Staff took this session down. Reason: ${reason}`,
    dedupe: 'taken_down',
  })
  await recordAudit({
    actorId: actor.id,
    action: 'cp_session.taken_down',
    targetType: 'cp_session',
    targetId: row.id,
    after: {
      cancelledJobs: result.cancelledJobs,
      cancelledEmails: result.cancelledEmails,
    },
    reason,
    requestId,
  })
  return { session: sessionView(await getSessionRow(row.id)) }
}

export async function approveLink({ actor, row, note, requestId }) {
  const pool = requirePool()
  if (row.status !== 'pending_review')
    throw sessionError(409, 'invalid_status', 'This link is not waiting.')
  if (Date.parse(row.starts_at) < Date.now())
    throw sessionError(409, 'invalid_status', 'This session already started.')
  const claimed = (
    await pool.query(
      `UPDATE cp_sessions SET link_reviewed_by=$2, link_reviewed_at=now(),
              review_note=$3, version=version+1, updated_at=now()
        WHERE id=$1 AND status='pending_review' RETURNING *`,
      [row.id, actor.id, note || null],
    )
  ).rows[0]
  if (!claimed)
    throw sessionError(409, 'invalid_status', 'This link is not waiting.')
  const live = await goLive(claimed, actor.id)
  await recordAudit({
    actorId: actor.id,
    action: 'cp_session.link_approved',
    targetType: 'cp_session',
    targetId: row.id,
    after: { registerHost: row.register_host, reach: live.reach },
    reason: note || null,
    requestId,
  })
  await notifyAuthor(row, {
    title: `Live: ${row.title}`,
    body: `Staff approved the link on ${row.register_host}. Your group has been notified.`,
    dedupe: 'link_approved',
  })
  if (live.row.notify_everyone === 'requested')
    await requestEveryoneReview(live.row)
  return { session: sessionView(live.row), reach: live.reach }
}

export async function declineLink({ actor, row, reason, requestId }) {
  const pool = requirePool()
  const updated = (
    await pool.query(
      `UPDATE cp_sessions SET status='declined', link_reviewed_by=$2,
              link_reviewed_at=now(), review_note=$3, closed_at=now(),
              closed_by=$2, close_reason=$3, version=version+1, updated_at=now()
        WHERE id=$1 AND status='pending_review' RETURNING *`,
      [row.id, actor.id, reason],
    )
  ).rows[0]
  if (!updated)
    throw sessionError(409, 'invalid_status', 'This link is not waiting.')
  await notifyAuthor(row, {
    title: `Not published: ${row.title}`,
    body: `Staff did not approve the link on ${row.register_host}. ${reason}`,
    dedupe: 'link_declined',
  })
  await recordAudit({
    actorId: actor.id,
    action: 'cp_session.link_declined',
    targetType: 'cp_session',
    targetId: row.id,
    after: { registerHost: row.register_host },
    reason,
    requestId,
  })
  return { session: sessionView(await getSessionRow(row.id)) }
}

export async function decideEveryone({ actor, row, approve, note, requestId }) {
  const pool = requirePool()
  if (row.notify_everyone !== 'requested')
    throw sessionError(409, 'invalid_status', 'No request is waiting.')
  if (approve && row.status !== 'published')
    throw sessionError(
      409,
      'invalid_status',
      'Publish the session (approve its link) first.',
    )
  const updated = (
    await pool.query(
      `UPDATE cp_sessions SET notify_everyone=$2, everyone_reviewed_by=$3,
              everyone_reviewed_at=now(), review_note=COALESCE($4, review_note),
              version=version+1, updated_at=now()
        WHERE id=$1 AND notify_everyone='requested' RETURNING *`,
      [row.id, approve ? 'approved' : 'declined', actor.id, note || null],
    )
  ).rows[0]
  if (!updated)
    throw sessionError(409, 'invalid_status', 'No request is waiting.')
  let jobs = null
  if (approve) {
    await publishDirectContent({
      contentType: 'event',
      slug: row.event_slug,
      payload: eventPayload(updated, { remindAllMembers: true }),
      actorId: actor.id,
      groupSlugs: contentGroupSlugs(),
    })
    jobs = await syncReminders()
  }
  await notifyAuthor(row, {
    title: approve
      ? `Everyone will be reminded: ${row.title}`
      : `Group only: ${row.title}`,
    body: approve
      ? 'Staff approved reminders for every YOUNGO member.'
      : `Staff kept reminders to your group.${note ? ` ${note}` : ''}`,
    dedupe: `everyone_${approve ? 'approved' : 'declined'}:${updated.version}`,
  })
  await recordAudit({
    actorId: actor.id,
    action: approve
      ? 'cp_session.everyone_approved'
      : 'cp_session.everyone_declined',
    targetType: 'cp_session',
    targetId: row.id,
    after: { jobs },
    reason: note || null,
    requestId,
  })
  return { session: sessionView(await getSessionRow(row.id)) }
}

/**
 * Render what the group email and the pages will look like for the form as
 * typed so far. Nothing is stored or sent; invalid or empty fields fall back
 * to a sample date so the layout is always visible.
 */
export async function previewSession({ wg, input = {} }) {
  const { renderEmailTemplate } = await import('./notifications/templates.js')
  const name = groupName(wg) || 'Working group'
  const layout = cleanLayout(input.layout, { groupName: name })
  const extras = String(input.description || '').slice(0, 2000)
  const valid = (zone) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone })
      return zone
    } catch {
      return null
    }
  }
  const zone = valid(String(input.timeZone || 'UTC')) || 'UTC'
  let startsAt =
    input.date && input.time
      ? zonedTimeToUtc(input.date, input.time, zone)
      : null
  const sample = !startsAt
  if (!startsAt) {
    const next = new Date(Date.now() + 5 * 86400000)
    next.setUTCHours(16, 0, 0, 0)
    startsAt = next.toISOString()
  }
  const minutes = Number(input.durationMinutes) || 90
  const endsAt = new Date(Date.parse(startsAt) + minutes * 60000).toISOString()
  const viewer = valid(String(input.viewerZone || ''))
  const hint = viewer ? localHint(startsAt, viewer) : ''
  const link = registerLinkStatus(input.registerUrl)
  const poster = isHubPosterPath(input.imageUrl) ? input.imageUrl : null
  const row = { layout: layout.value }
  const rendered = await renderEmailTemplate('wg_session', {
    title: String(input.title || '').trim() || 'Your session title',
    groupName: name,
    whenUtc: formatUtcRange(startsAt, endsAt),
    localHint: hint ? `Your time: ${hint}` : '',
    description: extras,
    ...emailLayout(row),
    imageUrl: absolute(poster),
    registerUrl: link.ok ? link.url : 'https://example.org/register',
    actionUrl: absolute('/calendar/your-session'),
  })
  return {
    sampleDate: sample,
    errors: layout.errors,
    layout: layout.value,
    email: { subject: rendered.subject, html: rendered.html },
    eventText: composeSessionText({ layout: layout.value, extras }),
    announcementText: composeSessionText({
      layout: layout.value,
      extras,
      when: whenLine(startsAt, endsAt),
    }),
    when: whenLine(startsAt, endsAt),
    startsAt,
    endsAt,
  }
}
