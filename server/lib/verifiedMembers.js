// Verified YOUNGO membership list (the constituency list) held in the Hub.
//
// the owner, 16 Dec 2026: the verified list is the constituency list; people who
// unsubscribed are taken off it, and the up-to-date list is visible only to
// the Membership Team and admins. Everyone else, signed in or not, is denied.
import { getPool } from './db.js'
import { canonicalMailbox } from '../../shared/mailAddress.js'

export const REMOVAL_KINDS = ['unsubscribed', 'leaving_request', 'admin']
const PAGE_SIZE_MAX = 200

/** Same key as constituencyAddressKey(): canonical mailbox, else lowercased. */
export function addressKeyOf(address) {
  return (
    canonicalMailbox(address) ||
    String(address || '')
      .trim()
      .toLowerCase()
  )
}

/** Admins and accounts holding the membership_team team role. */
export function canViewVerifiedMembers(account, access) {
  if (!account) return false
  if (account.role === 'admin') return true
  return Boolean(access?.teamRoles?.includes('membership_team'))
}

function pageArgs({ page, pageSize }) {
  const size = Math.min(
    PAGE_SIZE_MAX,
    Math.max(1, Number.parseInt(pageSize, 10) || 100),
  )
  const number = Math.max(1, Number.parseInt(page, 10) || 1)
  return { size, number, offset: (number - 1) * size }
}

function cleanSearch(search) {
  return String(search || '')
    .trim()
    .toLowerCase()
    .slice(0, 120)
}

function likePattern(text) {
  return `%${text.replace(/[\\%_]/g, (c) => '\\' + c)}%`
}

const ROW_SELECT = `
  m.id, m.email, m.display_name, m.list_source, m.import_batch, m.imported_at,
  m.removed_at, m.removal_kind, m.removal_reason, m.removal_source,
  m.removal_requested_at, m.removal_batch,
  h.id IS NOT NULL AS has_hub_account,
  h.membership_status AS hub_membership_status,
  h.hub_access_status AS hub_access_status`

function toItem(row) {
  return {
    id: row.id,
    email: row.email,
    name: row.display_name || '',
    listSource: row.list_source,
    importBatch: row.import_batch,
    importedAt: row.imported_at,
    removedAt: row.removed_at,
    removalKind: row.removal_kind,
    removalReason: row.removal_reason,
    removalSource: row.removal_source,
    removalRequestedAt: row.removal_requested_at,
    removalBatch: row.removal_batch,
    hubAccount: row.has_hub_account
      ? {
          membershipStatus: row.hub_membership_status,
          hubAccessStatus: row.hub_access_status,
        }
      : null,
  }
}

/**
 * One page of the current list or of the removed rows, plus the counts.
 * status: 'current' (default) | 'removed'.
 */
export async function listVerifiedMembers(
  { status = 'current', search = '', page, pageSize } = {},
  pool = getPool(),
) {
  if (!pool) throw new Error('The verified membership list needs the database.')
  const removed = status === 'removed'
  const text = cleanSearch(search)
  const { size, number, offset } = pageArgs({ page, pageSize })
  const params = []
  const where = [removed ? 'm.removed_at IS NOT NULL' : 'm.removed_at IS NULL']
  if (text) {
    params.push(likePattern(text))
    where.push(
      `(m.address_key LIKE $${params.length} OR lower(m.display_name) LIKE $${params.length})`,
    )
  }
  const whereSql = where.join(' AND ')
  const order = removed ? 'm.removed_at DESC, m.address_key' : 'm.address_key'
  const [rows, filtered, summary] = await Promise.all([
    pool.query(
      `SELECT ${ROW_SELECT}
         FROM constituency_members m
         LEFT JOIN hub_accounts h ON lower(h.email) = m.address_key
        WHERE ${whereSql}
        ORDER BY ${order}
        LIMIT ${size} OFFSET ${offset}`,
      params,
    ),
    pool.query(
      `SELECT count(*)::int AS n FROM constituency_members m WHERE ${whereSql}`,
      params,
    ),
    verifiedMembersSummary(pool),
  ])
  return {
    status: removed ? 'removed' : 'current',
    search: text,
    page: number,
    pageSize: size,
    total: filtered.rows[0].n,
    items: rows.rows.map(toItem),
    summary,
  }
}

export async function verifiedMembersSummary(pool = getPool()) {
  const { rows } = await pool.query(
    `SELECT
       count(*) FILTER (WHERE removed_at IS NULL)::int AS current,
       count(*) FILTER (WHERE removed_at IS NOT NULL)::int AS removed,
       count(*)::int AS ever,
       count(*) FILTER (WHERE removal_kind = 'unsubscribed')::int AS unsubscribed,
       count(*) FILTER (WHERE removal_kind = 'leaving_request')::int AS leaving_request,
       count(*) FILTER (WHERE removal_kind = 'admin')::int AS admin,
       max(imported_at) AS last_imported_at,
       max(removed_at) AS last_removed_at
     FROM constituency_members`,
  )
  const r = rows[0]
  return {
    current: r.current,
    removed: r.removed,
    everOnList: r.ever,
    removedByKind: {
      unsubscribed: r.unsubscribed,
      leaving_request: r.leaving_request,
      admin: r.admin,
    },
    lastImportedAt: r.last_imported_at,
    lastRemovedAt: r.last_removed_at,
  }
}

/**
 * Take one address off the current list (no-op if absent or already off).
 * Runs on the given client so callers can keep it inside their transaction.
 * Returns true when a row changed.
 */
export async function removeFromVerifiedList(
  client,
  address,
  {
    kind = 'unsubscribed',
    reason = '',
    source = '',
    requestedAt = null,
    batch = '',
  } = {},
) {
  if (!REMOVAL_KINDS.includes(kind)) throw new Error('Unknown removal kind.')
  const key = addressKeyOf(address)
  if (!key || !key.includes('@')) return false
  const { rowCount } = await client.query(
    `UPDATE constituency_members
        SET removed_at = now(), removal_kind = $2, removal_reason = $3,
            removal_source = $4,
            removal_requested_at = COALESCE($5::timestamptz, now()),
            removal_batch = $6
      WHERE address_key = $1 AND removed_at IS NULL`,
    [key, kind, reason, source, requestedAt, batch],
  )
  return rowCount > 0
}

/**
 * Put an address back on the current list after it was taken off for an
 * unsubscribe, when the person chose to keep their membership. Only undoes
 * 'unsubscribed' removals; leaving requests and admin removals stay.
 */
export async function restoreUnsubscribedToVerifiedList(client, address) {
  const key = addressKeyOf(address)
  if (!key || !key.includes('@')) return false
  const { rowCount } = await client.query(
    `UPDATE constituency_members
        SET removed_at = NULL, removal_kind = NULL, removal_reason = '',
            removal_source = '', removal_requested_at = NULL, removal_batch = ''
      WHERE address_key = $1 AND removal_kind = 'unsubscribed'`,
    [key],
  )
  return rowCount > 0
}
