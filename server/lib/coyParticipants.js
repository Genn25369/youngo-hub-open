import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findAccountByEmail } from './accounts.js'
import { getPool } from './db.js'
import { readJson, writeJson } from './jsonFile.js'

export const COY_SLUG = 'coy'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../data',
)
const allowlistPath = path.join(dataDir, 'coy-participant-allowlist.json')
const accountsPath = path.join(dataDir, 'hub-accounts.json')

const BLOCKED_MEMBERSHIP = new Set(['expired', 'terminated', 'rejected'])

function normalizeEmail(email) {
  return String(email || '')
    .trim()
    .toLowerCase()
}

function isActiveAccount(account) {
  if (!account) return false
  const status =
    account.hub_access_status || account.hubAccessStatus || 'active'
  const membership =
    account.membership_status || account.membershipStatus || 'active'
  if (status !== 'active') return false
  if (BLOCKED_MEMBERSHIP.has(membership)) return false
  return true
}

function publicEntry(row, account = null) {
  return {
    accountId: String(row.account_id ?? row.accountId),
    email: normalizeEmail(row.email || account?.email || ''),
    name:
      account?.name ||
      [
        account?.first_name || account?.firstName,
        account?.last_name || account?.lastName,
      ]
        .filter(Boolean)
        .join(' ') ||
      row.email ||
      null,
    note: row.note || null,
    addedBy: row.added_by ?? row.addedBy ?? null,
    createdAt: row.created_at ?? row.createdAt,
  }
}

function readAllowlistFile() {
  return readJson(allowlistPath, [])
}

function writeAllowlistFile(rows) {
  writeJson(allowlistPath, rows)
}

/**
 * Account ids currently on the COY participant allowlist and still active.
 */
export async function listCoyParticipantAccountIds() {
  const entries = await listCoyParticipants()
  return entries.map((entry) => entry.accountId)
}

export async function listCoyParticipants() {
  const pool = getPool()
  if (pool) {
    try {
      const { rows } = await pool.query(
        `SELECT p.account_id, p.email, p.note, p.added_by, p.created_at,
                a.name, a.first_name, a.last_name,
                a.hub_access_status, a.membership_status
           FROM coy_participant_allowlist p
           JOIN hub_accounts a ON a.id = p.account_id
          WHERE a.hub_access_status = 'active'
            AND a.membership_status NOT IN ('expired', 'terminated', 'rejected')
          ORDER BY lower(COALESCE(a.name, p.email)), p.created_at DESC`,
      )
      return rows.map((row) =>
        publicEntry(row, {
          name: row.name,
          first_name: row.first_name,
          last_name: row.last_name,
          email: row.email,
        }),
      )
    } catch (error) {
      if (error?.code !== '42P01') throw error
    }
  }

  const accounts = readJson(accountsPath, [])
  return readAllowlistFile()
    .map((row) => {
      const account = accounts.find(
        (item) => String(item.id) === String(row.accountId),
      )
      if (!isActiveAccount(account)) return null
      return publicEntry(row, account)
    })
    .filter(Boolean)
    .sort((a, b) =>
      String(a.name || a.email).localeCompare(String(b.name || b.email)),
    )
}

export async function isCoyAllowlisted(accountId) {
  if (!accountId) return false
  const ids = await listCoyParticipantAccountIds()
  return ids.includes(String(accountId))
}

/**
 * Add Hub accounts to the allowlist by email. Missing / inactive accounts are
 * reported; they are never invented.
 */
export async function addCoyParticipantsByEmail({
  emails,
  addedBy,
  note = null,
}) {
  const wanted = [
    ...new Set(
      (Array.isArray(emails) ? emails : String(emails || '').split(/[\s,;]+/))
        .map(normalizeEmail)
        .filter(Boolean),
    ),
  ].slice(0, 500)

  const added = []
  const already = []
  const missing = []
  const inactive = []
  const cleanNote =
    String(note || '')
      .trim()
      .slice(0, 240) || null

  for (const email of wanted) {
    const account = await findAccountByEmail(email)
    if (!account) {
      missing.push(email)
      continue
    }
    if (!isActiveAccount(account)) {
      inactive.push(email)
      continue
    }

    const pool = getPool()
    if (pool) {
      try {
        const inserted = await pool.query(
          `INSERT INTO coy_participant_allowlist(account_id, email, added_by, note)
           VALUES ($1,$2,$3,$4)
           ON CONFLICT (account_id) DO NOTHING
           RETURNING account_id, email, note, added_by, created_at`,
          [
            account.id,
            normalizeEmail(account.email || email),
            addedBy,
            cleanNote,
          ],
        )
        if (inserted.rows[0]) {
          added.push(publicEntry(inserted.rows[0], account))
          continue
        }
        if (cleanNote) {
          await pool.query(
            `UPDATE coy_participant_allowlist
                SET email = $2, note = COALESCE($3, note)
              WHERE account_id = $1`,
            [account.id, normalizeEmail(account.email || email), cleanNote],
          )
        }
        already.push(
          publicEntry(
            {
              account_id: account.id,
              email: account.email || email,
              note: cleanNote,
              added_by: addedBy,
              created_at: new Date().toISOString(),
            },
            account,
          ),
        )
        continue
      } catch (error) {
        if (error?.code !== '42P01') throw error
      }
    }

    const list = readAllowlistFile()
    const existing = list.find(
      (row) => String(row.accountId) === String(account.id),
    )
    if (existing) {
      existing.email = normalizeEmail(account.email || email)
      if (cleanNote) existing.note = cleanNote
      writeAllowlistFile(list)
      already.push(publicEntry(existing, account))
      continue
    }
    const row = {
      accountId: String(account.id),
      email: normalizeEmail(account.email || email),
      addedBy,
      note: cleanNote,
      createdAt: new Date().toISOString(),
    }
    list.push(row)
    writeAllowlistFile(list)
    added.push(publicEntry(row, account))
  }

  return { added, already, missing, inactive, requested: wanted.length }
}

export async function removeCoyParticipant(accountId) {
  const id = String(accountId || '')
  if (!id) return false
  const pool = getPool()
  if (pool) {
    try {
      const { rowCount } = await pool.query(
        `DELETE FROM coy_participant_allowlist WHERE account_id = $1`,
        [id],
      )
      return rowCount > 0
    } catch (error) {
      if (error?.code !== '42P01') throw error
    }
  }
  const list = readAllowlistFile()
  const next = list.filter((row) => String(row.accountId) !== id)
  writeAllowlistFile(next)
  return next.length !== list.length
}

/**
 * Email audience = allowlisted participants who opted into group_mail
 * (or announcement if group_mail prefs are missing in fixture mode).
 */
export async function listCoyEmailAudienceIds() {
  const participantIds = await listCoyParticipantAccountIds()
  if (!participantIds.length) return []

  const { listEligibleNotificationAccountIds } =
    await import('./notifications/store.js')
  const eligible = await listEligibleNotificationAccountIds({
    category: 'group_mail',
    scope: { type: 'account_ids', ids: participantIds },
  })
  return eligible
}
