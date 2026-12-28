// Usage insights: last-active dates and daily totals. See migration 074 for
// what is stored. Totals never carry an account id. Off unless
// USAGE_INSIGHTS_ENABLED=true, so a release cannot start collecting by itself.
import { getPool } from './db.js'
import { cookieValue, SESSION_COOKIE } from './security.js'
import { actionLabel, PAGE_LABELS } from '../../shared/usage.js'

export const USAGE_RETENTION_DAYS = 396
export const USAGE_PERIODS = [7, 30, 90]
const DAY_MS = 86_400_000

export function usageEnabled(env = process.env) {
  return (
    String(env.USAGE_INSIGHTS_ENABLED || '').toLowerCase() === 'true' &&
    Boolean(getPool())
  )
}

export function utcDay(now = new Date()) {
  return now.toISOString().slice(0, 10)
}

// Which accounts opened which page today, so a page's people are counted once.
// Memory only and cleared each day; a restart can count someone twice.
let seenDay = ''
let seen = new Set()

function firstToday(day, page, accountId) {
  if (day !== seenDay) {
    seenDay = day
    seen = new Set()
  }
  const key = `${page}|${accountId}`
  if (seen.has(key)) return false
  seen.add(key)
  return true
}

async function addToday(db, day, kind, name, { people = 0, failed = 0 } = {}) {
  await db.query(
    `INSERT INTO usage_daily AS u (day, kind, name, total, people, failed)
     VALUES ($1, $2, $3, 1, $4, $5)
     ON CONFLICT (day, kind, name) DO UPDATE
       SET total = u.total + 1,
           people = u.people + EXCLUDED.people,
           failed = u.failed + EXCLUDED.failed`,
    [day, kind, name, people, failed],
  )
}

/** Set today's date on the account and count it once as active today. */
async function markActive(db, accountId, day) {
  const { rows } = await db.query(
    `UPDATE hub_accounts SET last_active_on = $2::date
      WHERE id = $1 AND (last_active_on IS NULL OR last_active_on < $2::date)
      RETURNING (created_at AT TIME ZONE 'UTC')::date = $2::date AS is_new`,
    [accountId, day],
  )
  if (!rows.length) return
  await addToday(db, day, 'active', rows[0].is_new ? 'new' : 'returning')
  await db.query(`DELETE FROM usage_daily WHERE day < $1::date - $2::int`, [
    day,
    USAGE_RETENTION_DAYS,
  ])
}

export function isPage(page) {
  return typeof page === 'string' && Object.hasOwn(PAGE_LABELS, page)
}

/** Record that a signed-in member opened a page. */
export async function recordView(accountId, page, { now = new Date() } = {}) {
  if (!isPage(page)) throw new Error('Unknown usage page.')
  const db = getPool()
  const day = utcDay(now)
  await markActive(db, accountId, day)
  await addToday(db, day, 'view', page, {
    people: firstToday(day, page, accountId) ? 1 : 0,
  })
}

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * The name to count a finished request under, or null to leave it out. The
 * route pattern is used, so ids and slugs are never part of the name. Requests
 * from agents and services, which send a token header, are not member activity.
 */
export function actionName(req) {
  if (!WRITES.has(req.method) || !req.route) return null
  if (req.headers.authorization || req.headers['x-session-token']) return null
  if (typeof req.route.path !== 'string') return null
  const route = `${req.baseUrl}${req.route.path}`.replace(/^\/api/, '')
  if (route.startsWith('/member/usage')) return null
  const signedIn = Boolean(cookieValue(req, SESSION_COOKIE))
  if (!signedIn && !route.startsWith('/auth/')) return null
  return `${req.method} ${route}`.slice(0, 160)
}

/** Counts actions after the response is sent; it can never delay or fail one. */
export function countActions({ enabled = usageEnabled } = {}) {
  return (req, res, next) => {
    if (WRITES.has(req.method) && enabled()) {
      res.on('finish', () => {
        const name = actionName(req)
        if (!name) return
        addToday(getPool(), utcDay(), 'action', name, {
          failed: res.statusCode >= 400 ? 1 : 0,
        }).catch(logUsageError)
      })
    }
    next()
  }
}

export function logUsageError(error) {
  console.error(
    JSON.stringify({ event: 'usage_error', code: error?.code || 'unknown' }),
  )
}

/** Everything the admin usage page shows for the last `days` UTC days. */
export async function usageSummary({ days = 30, now = new Date() } = {}) {
  const period = USAGE_PERIODS.includes(Number(days)) ? Number(days) : 30
  const enabled = usageEnabled()
  const db = getPool()
  if (!db)
    return {
      enabled,
      period,
      accounts: null,
      daily: [],
      pages: [],
      actions: [],
    }
  const today = utcDay(now)
  const from = utcDay(new Date(Date.parse(today) - (period - 1) * DAY_MS))
  const [accounts, active, totals] = await Promise.all([
    db.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE hub_access_status = 'active')::int AS "fullAccess",
              count(*) FILTER (WHERE last_active_on = $1::date)::int AS "activeToday",
              count(*) FILTER (WHERE last_active_on > $1::date - 7)::int AS "active7",
              count(*) FILTER (WHERE last_active_on > $1::date - 30)::int AS "active30"
         FROM hub_accounts`,
      [today],
    ),
    db.query(
      `SELECT day::text AS day, name, total FROM usage_daily
        WHERE kind = 'active' AND day BETWEEN $1 AND $2`,
      [from, today],
    ),
    db.query(
      `SELECT kind, name, sum(total)::int AS total, sum(people)::int AS people,
              sum(failed)::int AS failed
         FROM usage_daily
        WHERE kind IN ('view', 'action') AND day BETWEEN $1 AND $2
        GROUP BY kind, name ORDER BY sum(total) DESC, name`,
      [from, today],
    ),
  ])

  // Days before collection started are left out rather than shown as zero.
  const byDay = new Map()
  for (const row of active.rows) {
    const entry = byDay.get(row.day) || { day: row.day, new: 0, returning: 0 }
    entry[row.name] = row.total
    byDay.set(row.day, entry)
  }
  const first = [...byDay.keys()].sort()[0]
  const daily = []
  for (let at = Date.parse(first); at <= Date.parse(today); at += DAY_MS) {
    const day = utcDay(new Date(at))
    daily.push(byDay.get(day) || { day, new: 0, returning: 0 })
  }
  const pick = (kind) => totals.rows.filter((row) => row.kind === kind)
  return {
    enabled,
    period,
    accounts: accounts.rows[0],
    daily,
    pages: pick('view').map(({ name, total, people }) => ({
      key: name,
      label: PAGE_LABELS[name] || name,
      total,
      peoplePerDay: Math.round((people / Math.max(1, daily.length)) * 10) / 10,
    })),
    actions: pick('action').map(({ name, total, failed }) => ({
      key: name,
      label: actionLabel(name),
      total,
      failed,
    })),
  }
}
