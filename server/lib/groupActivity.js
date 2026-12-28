import { getPool } from './db.js'
import * as store from './store.js'
import { UNFCCC_FILINGS } from '../../shared/unfcccFilings.js'
import {
  buildGroupActivityMap,
  compareGroupsByActivity,
  emptyGroupActivity,
} from '../../shared/groupActivity.js'

const FILING_WG_BY_SLUG = new Map(
  UNFCCC_FILINGS.filter((item) => item?.slug && item?.wg).map((item) => [
    item.slug,
    item.wg,
  ]),
)

function toIso(value) {
  if (!value) return null
  if (value instanceof Date) return value.toISOString()
  return String(value)
}

function dateEndOfDayIso(value) {
  if (!value) return null
  const text =
    value instanceof Date ? value.toISOString().slice(0, 10) : String(value)
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/)
  return match ? `${match[1]}T23:59:00.000Z` : null
}

async function safeQuery(pool, sql, params = []) {
  try {
    const { rows } = await pool.query(sql, params)
    return rows
  } catch (error) {
    if (error?.code === '42P01' || error?.code === '42703') return []
    throw error
  }
}

export async function loadGroupActivity({
  includePrivate = false,
  now = new Date(),
} = {}) {
  const nowDate = now instanceof Date ? now : new Date(now)
  const announcements = store.listAnnouncements()
  const events = store.listEvents()
  const filings = store.listFilings(nowDate)
  const submissions = store.listSubmissions('open')

  const announcementWgBySlug = new Map(
    announcements
      .filter((item) => item?.slug && item?.wg)
      .map((item) => [
        item.slug,
        typeof item.wg === 'string' ? item.wg : item.wg?.slug,
      ]),
  )

  const notificationEvents = []
  let publicActions = []
  let negotiationCalls = []
  let wgActivities = []

  const pool = getPool()
  if (pool) {
    const nowIso = nowDate.toISOString()
    const [noteRows, eventJobRows, actionRows, callRows, activityRows] =
      await Promise.all([
        safeQuery(
          pool,
          `SELECT kind, source_type, source_id, MAX(created_at) AS latest_at
             FROM member_notifications
            WHERE kind IN ('filing_reminder', 'deadline_reminder')
              AND created_at <= $1
            GROUP BY kind, source_type, source_id`,
          [nowIso],
        ),
        safeQuery(
          pool,
          `SELECT audience_wg AS wg_slug, MAX(COALESCE(finished_at, fire_at)) AS latest_at
             FROM event_notification_jobs
            WHERE audience_wg IS NOT NULL
              AND status = 'done'
              AND COALESCE(finished_at, fire_at) <= $1
            GROUP BY audience_wg`,
          [nowIso],
        ),
        safeQuery(
          pool,
          `SELECT wg_slug,
                  MAX(reviewed_at) FILTER (WHERE reviewed_at <= $1) AS latest_at,
                  MIN(deadline_at) FILTER (WHERE deadline_at > $1) AS next_deadline_at,
                  COUNT(*) FILTER (WHERE deadline_at > $1)::int AS open_count
             FROM public_actions
            WHERE status = 'open'
              AND reviewed_at IS NOT NULL
              AND reviewed_by IS NOT NULL
              AND ($2::boolean OR visibility = 'public')
            GROUP BY wg_slug`,
          [nowIso, Boolean(includePrivate)],
        ),
        safeQuery(
          pool,
          `SELECT tw.working_group_slug AS wg_slug,
                  MAX(c.updated_at) FILTER (WHERE c.updated_at <= $1) AS latest_at,
                  MIN(c.external_deadline_date) FILTER (WHERE c.external_deadline_date >= ($1::timestamptz AT TIME ZONE 'UTC')::date) AS next_deadline_date,
                  COUNT(DISTINCT c.id) FILTER (WHERE c.external_deadline_date IS NULL OR c.external_deadline_date >= ($1::timestamptz AT TIME ZONE 'UTC')::date)::int AS open_count
             FROM negotiation_calls c
             JOIN negotiation_track_calls tc ON tc.call_id = c.id
             JOIN negotiation_track_working_groups tw ON tw.track_id = tc.track_id
            WHERE c.publication_status = 'published'
              AND c.status = 'open'
            GROUP BY tw.working_group_slug`,
          [nowIso],
        ),
        includePrivate
          ? safeQuery(
              pool,
              `SELECT wg_slug,
                      MAX(created_at) FILTER (WHERE created_at <= $1) AS latest_at
                 FROM wg_activities
                GROUP BY wg_slug`,
              [nowIso],
            )
          : Promise.resolve([]),
      ])

    for (const row of noteRows) {
      let wg = null
      if (row.source_type === 'unfccc_filing') {
        wg = FILING_WG_BY_SLUG.get(row.source_id) || null
      } else if (row.source_type === 'announcement') {
        wg = announcementWgBySlug.get(row.source_id) || null
      }
      if (!wg || !row.latest_at) continue
      notificationEvents.push({
        wg,
        at: toIso(row.latest_at),
        kind: 'submission_notification',
      })
    }

    for (const row of eventJobRows) {
      if (!row.wg_slug || !row.latest_at) continue
      notificationEvents.push({
        wg: row.wg_slug,
        at: toIso(row.latest_at),
        kind: 'event',
      })
    }

    publicActions = actionRows.map((row) => ({
      wg: row.wg_slug,
      reviewedAt: toIso(row.latest_at),
      deadlineAt: toIso(row.next_deadline_at),
      openCount: Number(row.open_count) || 0,
    }))

    negotiationCalls = callRows.map((row) => ({
      wg: row.wg_slug,
      updatedAt: toIso(row.latest_at),
      deadlineAt: dateEndOfDayIso(row.next_deadline_date),
      openCount: Number(row.open_count) || 0,
    }))

    wgActivities = activityRows
      .filter((row) => row.wg_slug && row.latest_at)
      .map((row) => ({
        wg: row.wg_slug,
        at: toIso(row.latest_at),
      }))
  }

  return buildGroupActivityMap({
    announcements,
    events,
    filings,
    submissions,
    notificationEvents,
    publicActions,
    negotiationCalls,
    wgActivities,
    now: nowDate,
  })
}

export async function listGroupsWithActivity({
  includePrivate = false,
  now = new Date(),
} = {}) {
  const activityMap = await loadGroupActivity({ includePrivate, now })
  return store
    .listGroups()
    .map((group) => ({
      ...group,
      activity: activityMap.get(group.slug) || emptyGroupActivity(),
    }))
    .sort(compareGroupsByActivity)
}
