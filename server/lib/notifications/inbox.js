import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPool } from '../db.js'
import { readJson, writeJson } from '../jsonFile.js'
import { INBOX_CATEGORIES, assertSafeNotificationPayload } from './store.js'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../data',
)
const inboxPath = path.join(dataDir, 'member-notifications.json')

export const PRIORITIES = ['normal', 'urgent']
const MAX_INBOX = 100

function iso(value = new Date()) {
  return new Date(value).toISOString()
}

function clip(value, max) {
  const text = String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
  return text.slice(0, max)
}

/** Internal Hub paths only. Anything else falls back to the home page. */
export function safeActionUrl(value) {
  const text = String(value || '').trim()
  if (!text.startsWith('/') || text.startsWith('//') || /[\\\s]/.test(text))
    return '/'
  return text.slice(0, 500)
}

export function publicNotification(row) {
  if (!row) return null
  return {
    id: row.id,
    category: row.category,
    kind: row.kind,
    priority: row.priority,
    title: row.title,
    body: row.body || '',
    scopeLabel: row.scope_label ?? row.scopeLabel ?? null,
    actionUrl: row.action_url ?? row.actionUrl ?? '/',
    actionLabel: row.action_label ?? row.actionLabel ?? null,
    sourceType: row.source_type ?? row.sourceType ?? null,
    sourceId: row.source_id ?? row.sourceId ?? null,
    readAt: row.read_at ?? row.readAt ?? null,
    archivedAt: row.archived_at ?? row.archivedAt ?? null,
    expiresAt: row.expires_at ?? row.expiresAt ?? null,
    createdAt: row.created_at ?? row.createdAt,
  }
}

export function normalizeNotificationInput(input) {
  const category = String(input?.category || '')
  if (!INBOX_CATEGORIES.includes(category))
    throw new Error('Invalid notification category.')
  const title = clip(input?.title, 160)
  if (title.length < 2) throw new Error('A notification title is required.')
  const priority = PRIORITIES.includes(input?.priority)
    ? input.priority
    : 'normal'
  const deduplicationKey = clip(input?.deduplicationKey, 300)
  if (!input?.accountId || !deduplicationKey)
    throw new Error('Notification account and deduplication key are required.')
  assertSafeNotificationPayload({
    title,
    body: input?.body,
    scopeLabel: input?.scopeLabel,
    actionLabel: input?.actionLabel,
    sourceType: input?.sourceType,
    sourceId: input?.sourceId,
  })
  const expires = input?.expiresAt ? new Date(input.expiresAt) : null
  return {
    accountId: String(input.accountId),
    category,
    kind: clip(input?.kind || category, 80) || category,
    priority,
    title,
    body: clip(input?.body, 1000),
    scopeLabel: clip(input?.scopeLabel, 80) || null,
    actionUrl: safeActionUrl(input?.actionUrl),
    actionLabel: clip(input?.actionLabel, 80) || null,
    sourceType: clip(input?.sourceType, 80) || null,
    sourceId: input?.sourceId == null ? null : clip(input.sourceId, 160),
    deduplicationKey,
    actorId: input?.actorId ? String(input.actorId) : null,
    expiresAt:
      expires && Number.isFinite(expires.getTime()) ? iso(expires) : null,
  }
}

export async function createInboxNotification(input, { client = null } = {}) {
  const item = normalizeNotificationInput(input)
  const pool = client || getPool()
  if (pool) {
    const { rows } = await pool.query(
      `INSERT INTO member_notifications(
         account_id,category,kind,priority,title,body,scope_label,action_url,
         action_label,source_type,source_id,deduplication_key,actor_id,expires_at
       ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT(deduplication_key) DO NOTHING
       RETURNING *`,
      [
        item.accountId,
        item.category,
        item.kind,
        item.priority,
        item.title,
        item.body,
        item.scopeLabel,
        item.actionUrl,
        item.actionLabel,
        item.sourceType,
        item.sourceId,
        item.deduplicationKey,
        item.actorId,
        item.expiresAt,
      ],
    )
    return { created: Boolean(rows[0]), item: publicNotification(rows[0]) }
  }
  const list = readJson(inboxPath, [])
  const existing = list.find(
    (row) => row.deduplicationKey === item.deduplicationKey,
  )
  if (existing) return { created: false, item: publicNotification(existing) }
  const row = {
    id: randomUUID(),
    ...item,
    readAt: null,
    archivedAt: null,
    createdAt: iso(),
  }
  list.push(row)
  writeJson(inboxPath, list)
  return { created: true, item: publicNotification(row) }
}

function visibleNow(row, now) {
  const expires = row.expires_at ?? row.expiresAt
  return !expires || new Date(expires) > now
}

/** @param {{ category?: string, unreadOnly?: boolean, limit?: number, before?: string }} [options] */
export async function listInboxNotifications(accountId, options = {}) {
  const limit = Math.min(Math.max(Number(options.limit) || 30, 1), MAX_INBOX)
  const category = INBOX_CATEGORIES.includes(options.category)
    ? options.category
    : null
  const now = new Date()
  const pool = getPool()
  if (pool) {
    const params = [accountId, iso(now)]
    let sql = `SELECT * FROM member_notifications
      WHERE account_id=$1 AND archived_at IS NULL
        AND (expires_at IS NULL OR expires_at > $2)`
    if (category) {
      params.push(category)
      sql += ` AND category=$${params.length}`
    }
    if (options.unreadOnly) sql += ' AND read_at IS NULL'
    if (options.before) {
      params.push(iso(options.before))
      sql += ` AND created_at < $${params.length}`
    }
    params.push(limit)
    sql += ` ORDER BY created_at DESC, id DESC LIMIT $${params.length}`
    const { rows } = await pool.query(sql, params)
    return rows.map(publicNotification)
  }
  return readJson(inboxPath, [])
    .filter(
      (row) =>
        String(row.accountId) === String(accountId) &&
        !row.archivedAt &&
        visibleNow(row, now) &&
        (!category || row.category === category) &&
        (!options.unreadOnly || !row.readAt) &&
        (!options.before || new Date(row.createdAt) < new Date(options.before)),
    )
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, limit)
    .map(publicNotification)
}

export async function countUnreadNotifications(accountId) {
  const now = new Date()
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      `SELECT count(*)::int AS unread,
              count(*) FILTER (WHERE priority='urgent')::int AS urgent
         FROM member_notifications
        WHERE account_id=$1 AND read_at IS NULL AND archived_at IS NULL
          AND (expires_at IS NULL OR expires_at > $2)`,
      [accountId, iso(now)],
    )
    return { unread: rows[0].unread, urgent: rows[0].urgent }
  }
  const unread = readJson(inboxPath, []).filter(
    (row) =>
      String(row.accountId) === String(accountId) &&
      !row.readAt &&
      !row.archivedAt &&
      visibleNow(row, now),
  )
  return {
    unread: unread.length,
    urgent: unread.filter((row) => row.priority === 'urgent').length,
  }
}

export async function markNotificationsRead(
  accountId,
  { ids = null, all = false, sourceType = null, sourceId = null } = {},
) {
  const at = iso()
  const wanted = Array.isArray(ids) ? ids.map(String).slice(0, 200) : []
  const bySource = sourceType && sourceId != null
  if (!all && !wanted.length && !bySource) return 0
  const pool = getPool()
  if (pool) {
    const { rowCount } = all
      ? await pool.query(
          `UPDATE member_notifications SET read_at=$2
            WHERE account_id=$1 AND read_at IS NULL AND archived_at IS NULL`,
          [accountId, at],
        )
      : bySource
        ? await pool.query(
            `UPDATE member_notifications SET read_at=$2
              WHERE account_id=$1 AND read_at IS NULL
                AND source_type=$3 AND source_id=$4`,
            [accountId, at, String(sourceType), String(sourceId)],
          )
        : await pool.query(
            `UPDATE member_notifications SET read_at=$2
              WHERE account_id=$1 AND read_at IS NULL AND id::text = ANY($3::text[])`,
            [accountId, at, wanted],
          )
    return rowCount
  }
  const list = readJson(inboxPath, [])
  let count = 0
  for (const row of list) {
    if (String(row.accountId) !== String(accountId) || row.readAt) continue
    const match = all
      ? !row.archivedAt
      : bySource
        ? row.sourceType === String(sourceType) &&
          row.sourceId === String(sourceId)
        : wanted.includes(String(row.id))
    if (match) {
      row.readAt = at
      count += 1
    }
  }
  if (count) writeJson(inboxPath, list)
  return count
}

export async function archiveNotification(accountId, id) {
  const at = iso()
  const pool = getPool()
  if (pool) {
    const { rowCount } = await pool.query(
      `UPDATE member_notifications SET archived_at=$3, read_at=COALESCE(read_at,$3)
        WHERE account_id=$1 AND id::text=$2 AND archived_at IS NULL`,
      [accountId, String(id), at],
    )
    return rowCount > 0
  }
  const list = readJson(inboxPath, [])
  const row = list.find(
    (entry) =>
      String(entry.accountId) === String(accountId) &&
      String(entry.id) === String(id) &&
      !entry.archivedAt,
  )
  if (!row) return false
  row.archivedAt = at
  row.readAt = row.readAt || at
  writeJson(inboxPath, list)
  return true
}

/**
 * Mark specific notifications unread again (swipe right toggles read state).
 * Only the account's own, non-archived rows are touched.
 */
export async function markNotificationsUnread(accountId, ids) {
  const wanted = Array.isArray(ids) ? ids.map(String).slice(0, 200) : []
  if (!wanted.length) return 0
  const pool = getPool()
  if (pool) {
    const { rowCount } = await pool.query(
      `UPDATE member_notifications SET read_at=NULL
        WHERE account_id=$1 AND read_at IS NOT NULL AND archived_at IS NULL
          AND id::text = ANY($2::text[])`,
      [accountId, wanted],
    )
    return rowCount
  }
  const list = readJson(inboxPath, [])
  let count = 0
  for (const row of list) {
    if (
      String(row.accountId) === String(accountId) &&
      row.readAt &&
      !row.archivedAt &&
      wanted.includes(String(row.id))
    ) {
      row.readAt = null
      count += 1
    }
  }
  if (count) writeJson(inboxPath, list)
  return count
}

/**
 * Undo a dismissal. Archiving is a soft hide (sets archived_at and marks the
 * row read), so restoring clears archived_at and, when the row was unread
 * before it was dismissed, clears read_at too. Rows are never deleted.
 */
export async function unarchiveNotification(
  accountId,
  id,
  { restoreUnread = false } = {},
) {
  const pool = getPool()
  if (pool) {
    const { rowCount } = await pool.query(
      `UPDATE member_notifications
          SET archived_at=NULL,
              read_at=CASE WHEN $3::boolean THEN NULL ELSE read_at END
        WHERE account_id=$1 AND id::text=$2 AND archived_at IS NOT NULL`,
      [accountId, String(id), Boolean(restoreUnread)],
    )
    return rowCount > 0
  }
  const list = readJson(inboxPath, [])
  const row = list.find(
    (entry) =>
      String(entry.accountId) === String(accountId) &&
      String(entry.id) === String(id) &&
      entry.archivedAt,
  )
  if (!row) return false
  row.archivedAt = null
  if (restoreUnread) row.readAt = null
  writeJson(inboxPath, list)
  return true
}
