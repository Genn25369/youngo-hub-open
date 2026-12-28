import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findAccountById } from '../accounts.js'
import { getPool } from '../db.js'
import { readJson, writeJson } from '../jsonFile.js'
import { deliverPushPayload } from '../coyPush.js'
import { pushConfigured } from './config.js'
import {
  PUSH_CATEGORIES,
  assertSafeNotificationPayload,
  getNotificationPreferences,
} from './store.js'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../data',
)
const outboxPath = path.join(dataDir, 'push-outbox.json')
const MAX_ATTEMPTS = 4

function iso(value = new Date()) {
  return new Date(value).toISOString()
}

function publicPush(row) {
  if (!row) return null
  return {
    id: row.id,
    accountId: row.account_id ?? row.accountId,
    notificationId: row.notification_id ?? row.notificationId ?? null,
    category: row.category,
    deduplicationKey: row.deduplication_key ?? row.deduplicationKey,
    payload: row.payload || {},
    status: row.status,
    attempts: Number(row.attempts || 0),
    availableAt: row.available_at ?? row.availableAt,
    leaseUntil: row.lease_until ?? row.leaseUntil ?? null,
    lastErrorCode: row.last_error_code ?? row.lastErrorCode ?? null,
    createdAt: row.created_at ?? row.createdAt,
    sentAt: row.sent_at ?? row.sentAt ?? null,
  }
}

export async function enqueuePush({
  accountId,
  notificationId = null,
  category,
  deduplicationKey,
  payload = {},
  availableAt = new Date(),
}) {
  if (!PUSH_CATEGORIES.includes(category))
    throw new Error('Invalid push category.')
  if (!accountId || !deduplicationKey)
    throw new Error('Push account and deduplication key are required.')
  const stored = assertSafeNotificationPayload(payload)
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      `INSERT INTO push_outbox(account_id,notification_id,category,deduplication_key,payload,available_at)
       VALUES($1,$2,$3,$4,$5,$6)
       ON CONFLICT(deduplication_key) DO NOTHING
       RETURNING *`,
      [
        accountId,
        notificationId,
        category,
        deduplicationKey,
        stored,
        iso(availableAt),
      ],
    )
    return { created: Boolean(rows[0]), item: publicPush(rows[0]) }
  }
  const list = readJson(outboxPath, [])
  const existing = list.find((row) => row.deduplicationKey === deduplicationKey)
  if (existing) return { created: false, item: publicPush(existing) }
  const row = {
    id: randomUUID(),
    accountId,
    notificationId,
    category,
    deduplicationKey,
    payload: stored,
    status: 'queued',
    attempts: 0,
    availableAt: iso(availableAt),
    leaseUntil: null,
    createdAt: iso(),
    sentAt: null,
  }
  list.push(row)
  writeJson(outboxPath, list)
  return { created: true, item: publicPush(row) }
}

export async function claimDuePush({
  limit = 25,
  leaseMs = 5 * 60 * 1000,
  now = new Date(),
} = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100)
  const leaseUntil = iso(new Date(new Date(now).getTime() + leaseMs))
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      `WITH due AS (
         SELECT id FROM push_outbox
          WHERE status IN ('queued','retry') AND available_at <= $1
          ORDER BY available_at, created_at, id
          LIMIT $2
          FOR UPDATE SKIP LOCKED
       )
       UPDATE push_outbox p SET status='sending', attempts=p.attempts+1, lease_until=$3
         FROM due WHERE p.id=due.id
       RETURNING p.*`,
      [iso(now), safeLimit, leaseUntil],
    )
    return rows.map(publicPush)
  }
  const list = readJson(outboxPath, [])
  const due = list
    .filter(
      (row) =>
        ['queued', 'retry'].includes(row.status) &&
        new Date(row.availableAt) <= new Date(now),
    )
    .sort((a, b) => new Date(a.availableAt) - new Date(b.availableAt))
    .slice(0, safeLimit)
  for (const row of due) {
    row.status = 'sending'
    row.attempts = Number(row.attempts || 0) + 1
    row.leaseUntil = leaseUntil
  }
  if (due.length) writeJson(outboxPath, list)
  return due.map(publicPush)
}

export async function requeueExpiredPushLeases(now = new Date()) {
  const pool = getPool()
  if (pool) {
    const { rowCount } = await pool.query(
      `UPDATE push_outbox SET status='retry',available_at=$1,lease_until=NULL,
         last_error_code='lease_expired',last_error_at=$1
       WHERE status='sending' AND lease_until < $1`,
      [iso(now)],
    )
    return rowCount
  }
  const list = readJson(outboxPath, [])
  let count = 0
  for (const row of list) {
    if (row.status === 'sending' && new Date(row.leaseUntil) < new Date(now)) {
      row.status = 'retry'
      row.availableAt = iso(now)
      row.leaseUntil = null
      row.lastErrorCode = 'lease_expired'
      count += 1
    }
  }
  if (count) writeJson(outboxPath, list)
  return count
}

async function settle(item, changes) {
  const pool = getPool()
  if (pool) {
    const columns = {
      status: 'status',
      availableAt: 'available_at',
      leaseUntil: 'lease_until',
      lastErrorCode: 'last_error_code',
      lastErrorAt: 'last_error_at',
      sentAt: 'sent_at',
    }
    const entries = Object.entries(changes).filter(([key]) => columns[key])
    const values = entries.map(([, value]) => value)
    const sets = entries.map(([key], i) => `${columns[key]}=$${i + 1}`)
    values.push(item.id, item.attempts)
    const { rowCount } = await pool.query(
      `UPDATE push_outbox SET ${sets.join(',')}
        WHERE id=$${values.length - 1} AND attempts=$${values.length} AND status='sending'`,
      values,
    )
    return rowCount > 0
  }
  const list = readJson(outboxPath, [])
  const row = list.find(
    (entry) =>
      entry.id === item.id &&
      entry.attempts === item.attempts &&
      entry.status === 'sending',
  )
  if (!row) return false
  Object.assign(row, changes)
  writeJson(outboxPath, list)
  return true
}

export async function pushDecision(item, now = new Date()) {
  const expiry = Date.parse(item.payload?.expiresAt)
  if (Number.isFinite(expiry) && expiry <= new Date(now).getTime())
    return { allowed: false, reason: 'content_expired' }
  const account = await findAccountById(item.accountId)
  if (!account) return { allowed: false, reason: 'account_missing' }
  const status = account.hub_access_status ?? account.hubAccessStatus
  const membership = account.membership_status ?? account.membershipStatus
  if (
    status !== 'active' ||
    ['expired', 'terminated', 'rejected'].includes(membership)
  )
    return { allowed: false, reason: 'account_inactive' }
  const preferences = await getNotificationPreferences(item.accountId)
  if (!preferences.push[item.category])
    return { allowed: false, reason: 'preference_disabled' }
  return { allowed: true }
}

/** Deliver one claimed push item. Preferences and account state are rechecked. */
export async function processPush(item, env = process.env) {
  const decision = await pushDecision(item)
  if (!decision.allowed) {
    const ok = await settle(item, {
      status: 'suppressed',
      leaseUntil: null,
      lastErrorCode: decision.reason,
      lastErrorAt: iso(),
    })
    return {
      status: ok ? 'suppressed' : 'stale_claim',
      reason: decision.reason,
    }
  }
  if (!pushConfigured(env)) {
    const ok = await settle(item, {
      status: 'suppressed',
      leaseUntil: null,
      lastErrorCode: 'push_not_configured',
      lastErrorAt: iso(),
    })
    return { status: ok ? 'suppressed' : 'stale_claim' }
  }
  try {
    const p = item.payload
    const result = await deliverPushPayload({
      accountIds: [item.accountId],
      title: p.title,
      body: p.body,
      url: p.url || '/',
      tag: p.tag || `hub-${item.category}`,
      notificationId: item.notificationId,
      requireInteraction: p.priority === 'urgent',
    })
    if (!result.total) {
      const ok = await settle(item, {
        status: 'suppressed',
        leaseUntil: null,
        lastErrorCode: 'no_devices',
        lastErrorAt: iso(),
      })
      return { status: ok ? 'suppressed' : 'stale_claim', reason: 'no_devices' }
    }
    if (result.sent > 0) {
      const ok = await settle(item, {
        status: 'sent',
        leaseUntil: null,
        sentAt: iso(),
      })
      return { status: ok ? 'sent' : 'stale_claim' }
    }
    throw new Error('push_delivery_failed')
  } catch (error) {
    const exhausted = item.attempts >= MAX_ATTEMPTS
    const delayMinutes = Math.min(2 ** Math.max(item.attempts - 1, 0), 60)
    const ok = await settle(item, {
      status: exhausted ? 'failed' : 'retry',
      availableAt: exhausted
        ? item.availableAt
        : iso(Date.now() + delayMinutes * 60 * 1000),
      leaseUntil: null,
      lastErrorCode: String(error.message || 'push_failed').slice(0, 80),
      lastErrorAt: iso(),
    })
    return {
      status: ok ? (exhausted ? 'failed' : 'retry') : 'stale_claim',
    }
  }
}

export async function runPushBatch(env = process.env, { limit = 25 } = {}) {
  const claimed = await claimDuePush({ limit })
  const results = []
  for (const item of claimed) results.push(await processPush(item, env))
  return { processed: results.length, results }
}
