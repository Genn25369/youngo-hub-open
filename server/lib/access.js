import { deriveHubAuthority } from '../modules/authority/policy.ts'
import { loadPlatformAuthority } from '../modules/authority/repository.ts'
import {
  loadAuthorityOperationActor,
  loadTechnicalAccess,
} from '../modules/authority/operationAuthority.ts'
import { loadAuthorityShadowReport } from '../modules/authority/shadowRepository.ts'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPool } from './db.js'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../data',
)
const readJson = (name) => {
  try {
    const file = path.join(dataDir, name)
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  } catch {
    return []
  }
}

/** Dedicated offline source-side authority; never derived from an admin role.
 * @param {import('pg').PoolClient} client
 * @param {{token?: unknown, credentialId?: string}} identity
 * @param {string} instanceId
 * @param {string} targetAccountId
 * @param {string} capability
 */
export function getAuthorityOperationProfile(
  client,
  identity,
  instanceId,
  targetAccountId,
  capability,
) {
  return loadAuthorityOperationActor(
    client,
    identity,
    instanceId,
    targetAccountId,
    capability,
  )
}

/** @param {string} accountId @param {string} instanceId @param {import('pg').PoolClient} client */
export function getTechnicalAccessProfile(accountId, instanceId, client) {
  return loadTechnicalAccess(client, accountId, instanceId)
}

/** Diagnostic only. Never use this report to authorize a request.
 * @param {import('pg').PoolClient} client
 * @param {string} accountId
 * @param {Date} now
 */
export function getAuthorityShadowReport(client, accountId, now = new Date()) {
  return loadAuthorityShadowReport(client, accountId, now)
}

export async function getAccessProfile(account) {
  if (!account)
    return {
      teamRoles: [],
      wgAssignments: [],
      sessionWgs: [],
      negotiationAssignments: [],
      capabilities: [],
      manageAllWgs: false,
    }
  const pool = getPool()
  const teamRoles = new Set(pool ? [] : account.teamRoles || [])
  const wgAssignments = []
  const negotiationAssignments = [...(account.negotiationAssignments || [])]
  if (pool) {
    const { rows } = await pool.query(
      `SELECT scope_type, scope_id, role FROM account_assignments
       WHERE account_id=$1 AND status='active' AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())`,
      [account.id],
    )
    for (const row of rows) {
      if (row.scope_type === 'team') teamRoles.add(row.scope_id)
      if (row.scope_type === 'working_group')
        wgAssignments.push({ wgSlug: row.scope_id, role: row.role })
      if (['negotiation_track', 'negotiation_project'].includes(row.scope_type))
        negotiationAssignments.push({
          scopeType: row.scope_type,
          scopeId: row.scope_id,
          role: row.role,
        })
    }
  } else {
    for (const row of readJson('wg-progress.json')) {
      if (
        row.account_id === account.id &&
        row.status === 'active' &&
        ['contact', 'lead'].includes(row.role_in_wg)
      )
        wgAssignments.push({ wgSlug: row.wg_slug, role: row.role_in_wg })
    }
  }
  if (!pool && account.role === 'admin') {
    teamRoles.add('membership_team')
    teamRoles.add('gys_policy_team')
  }
  return deriveHubAuthority({
    role: account.role,
    teamRoles: [...teamRoles],
    wgAssignments,
    negotiationAssignments,
  })
}

export function hasCapability(access, capability) {
  return Boolean(access?.capabilities?.includes(capability))
}
export async function canManageWg(account, wgSlug) {
  const access = await getAccessProfile(account)
  return access.manageAllWgs || hasCapability(access, `wg.manage:${wgSlug}`)
}

/** Contact Points, plus people allowed only to post this group's sessions. */
export async function canPublishWgSessions(account, wgSlug) {
  const access = await getAccessProfile(account)
  return (
    access.manageAllWgs ||
    hasCapability(access, `wg.manage:${wgSlug}`) ||
    hasCapability(access, `wg.sessions:${wgSlug}`)
  )
}

export async function setTeamAssignment({
  accountId,
  teamRole,
  enabled,
  assignedBy,
}) {
  const pool = getPool()
  if (!pool) return
  if (enabled) {
    await pool.query(
      `INSERT INTO account_assignments(account_id,scope_type,scope_id,role,status,assigned_by)
       VALUES($1,'team',$2,'member','active',$3)
       ON CONFLICT(account_id,scope_type,scope_id,role)
       DO UPDATE SET status='active', ends_at=NULL, assigned_by=EXCLUDED.assigned_by, updated_at=now()`,
      [accountId, teamRole, assignedBy || null],
    )
  } else {
    await pool.query(
      `UPDATE account_assignments SET status='inactive', ends_at=now(), updated_at=now()
       WHERE account_id=$1 AND scope_type='team' AND scope_id=$2`,
      [accountId, teamRole],
    )
  }
}

export async function syncWgAssignment({
  accountId,
  wgSlug,
  role,
  status,
  assignedBy,
}) {
  const pool = getPool()
  if (!pool) return
  if (status === 'active' && ['contact', 'lead'].includes(role)) {
    await pool.query(
      `WITH deactivated AS (
         UPDATE account_assignments
         SET status='inactive', ends_at=now(), updated_at=now()
         WHERE account_id=$1 AND scope_type='working_group' AND scope_id=$2
           AND role <> $3 AND status='active'
       )
       INSERT INTO account_assignments(account_id,scope_type,scope_id,role,status,assigned_by)
       VALUES($1,'working_group',$2,$3,'active',$4)
       ON CONFLICT(account_id,scope_type,scope_id,role)
       DO UPDATE SET status='active', ends_at=NULL, assigned_by=EXCLUDED.assigned_by, updated_at=now()`,
      [accountId, wgSlug, role, assignedBy || null],
    )
  } else {
    await pool.query(
      `UPDATE account_assignments SET status='inactive', ends_at=now(), updated_at=now()
       WHERE account_id=$1 AND scope_type='working_group' AND scope_id=$2`,
      [accountId, wgSlug],
    )
  }
}

/** @param {string} accountId @param {Pick<import("pg").PoolClient, "query">} client */
export function getPlatformAccessProfile(accountId, client) {
  return loadPlatformAuthority(accountId, client)
}
