import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson } from './jsonFile.js'

// Working-group interests are no longer collected or used. Where the Hub used
// to scope things by a member's saved interests, it now uses the working
// groups the member actually joined (wg_workspace_progress, not rejected).
const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../data',
)

/** SQL: account `alias` has joined one of the groups in `slot` (text[]). */
export function joinedWorkingGroupSql(alias, slot) {
  return `EXISTS (
    SELECT 1 FROM wg_workspace_progress joined_wg
    WHERE joined_wg.account_id = ${alias}.id
      AND joined_wg.status <> 'rejected'
      AND joined_wg.wg_slug = ANY(${slot}::text[])
  )`
}

/** SQL: account `alias` has joined the group in `slot` (text, NULL = any). */
export function joinedWorkingGroupOrAnySql(alias, slot) {
  return `(${slot}::text IS NULL OR EXISTS (
    SELECT 1 FROM wg_workspace_progress joined_wg
    WHERE joined_wg.account_id = ${alias}.id
      AND joined_wg.status <> 'rejected'
      AND joined_wg.wg_slug = ${slot}::text
  ))`
}

/** SQL expression: the groups account `alias` has joined, as text[]. */
export function joinedWorkingGroupsSql(alias) {
  return `COALESCE((
    SELECT array_agg(DISTINCT joined_wg.wg_slug)
    FROM wg_workspace_progress joined_wg
    WHERE joined_wg.account_id = ${alias}.id
      AND joined_wg.status <> 'rejected'
  ), '{}'::text[])`
}

/** Fixture mode: groups an account has joined. */
export function joinedWorkingGroupsFixture(accountId) {
  return readJson(path.join(dataDir, 'wg-progress.json'), [])
    .filter(
      (row) =>
        String(row.account_id) === String(accountId) &&
        row.status !== 'rejected',
    )
    .map((row) => String(row.wg_slug))
}

export async function joinedWorkingGroups(pool, accountId) {
  if (!pool) return joinedWorkingGroupsFixture(accountId)
  const { rows } = await pool.query(
    `SELECT DISTINCT wg_slug FROM wg_workspace_progress
     WHERE account_id = $1 AND status <> 'rejected'`,
    [accountId],
  )
  return rows.map((row) => String(row.wg_slug))
}
