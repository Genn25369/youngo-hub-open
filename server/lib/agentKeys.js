// Personal connector keys. Stored as a hash. Never accepted by browser session routes.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { getPool } from './db.js'
import { accountCanSignIn, findAccountById } from './accounts.js'
import {
  normalizeMandateEmail,
  plannedMandateActions,
} from './mandateRoster.js'

export const KEY_PREFIX = 'yk_live_'
export const KEY_LIFETIME_DAYS = 90
export const MAX_ACTIVE_KEYS = 3
export const DEFAULT_YOUNGO_MCP_URL =
  'https://youngo-mcp-production.up.railway.app/mcp'

export function publicMcpUrl(env = process.env) {
  const raw = String(env.YOUNGO_MCP_PUBLIC_URL || DEFAULT_YOUNGO_MCP_URL).trim()
  return raw.replace(/\/+$/, '') || DEFAULT_YOUNGO_MCP_URL
}

const limits = new Map()

export function resetAgentKeyLimits() {
  limits.clear()
}

export function hitAgentKeyLimit(id, max, windowMs, now = Date.now()) {
  const current = limits.get(id)
  const bucket =
    !current || current.resetAt <= now
      ? { count: 0, resetAt: now + windowMs }
      : current
  bucket.count += 1
  limits.set(id, bucket)
  return bucket.count > max
}

export function hashAgentKey(secret) {
  return createHash('sha256')
    .update(String(secret || ''))
    .digest('hex')
}

export function mintAgentSecret() {
  const body = randomBytes(32).toString('base64url')
  const secret = `${KEY_PREFIX}${body}`
  return {
    secret,
    prefix: `${KEY_PREFIX}${body.slice(0, 6)}`,
    tokenHash: hashAgentKey(secret),
  }
}

export function tokensEqual(presented, expected) {
  const left = Buffer.from(String(presented || ''))
  const right = Buffer.from(String(expected || ''))
  if (!expected || left.length !== right.length) {
    if (right.length) timingSafeEqual(right, right)
    return false
  }
  return timingSafeEqual(left, right)
}

export function operatorIdSet(env = process.env) {
  return new Set(
    String(env.YOUNGO_OPERATOR_ACCOUNT_IDS || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  )
}

export function isDemoEmail(email) {
  return normalizeMandateEmail(email).endsWith('@youngo.demo')
}

export function rosterRef(email) {
  return createHash('sha256')
    .update(normalizeMandateEmail(email))
    .digest('hex')
    .slice(0, 16)
}

/**
 * Whether this account may hold a connector key.
 * `plan` is injectable in tests. Omit it to read the 2026 roster.
 */
export function decideEligibility(account, { operatorIds, plan } = {}) {
  const ids = operatorIds || operatorIdSet()
  const claims = plan?.claims || []
  const empty = {
    ok: false,
    connectorRole: null,
    claims,
    gate: 'not_on_roster',
  }
  if (!account) return empty
  if (isDemoEmail(account.email)) return { ...empty, gate: 'demo_account' }
  if (!accountCanSignIn(account))
    return { ...empty, gate: 'membership_blocked' }
  const entity = account.entity_type || account.entityType
  if (entity && entity !== 'individual') return empty
  const mandate = plan === undefined ? plannedMandateActions(account) : plan
  const mandateClaims = mandate?.claims || []
  if (mandate?.blocked)
    return { ...empty, claims: mandateClaims, gate: 'membership_blocked' }
  if (mandate?.matched && !mandate.emailVerified)
    return { ...empty, claims: mandateClaims, gate: 'pending_email' }
  const activeClaims = mandateClaims.filter((item) => item.status === 'active')
  const allowlisted = ids.has(account.id) && account.role === 'admin'
  if (allowlisted) {
    return {
      ok: true,
      connectorRole: 'operator',
      claims: activeClaims,
      gate: null,
    }
  }
  if (
    mandate?.matched &&
    mandate.emailVerified &&
    !mandate.blocked &&
    account.role === 'focal_point'
  ) {
    return {
      ok: true,
      connectorRole: 'focal_point',
      claims: activeClaims,
      gate: null,
    }
  }
  if (
    mandate?.matched &&
    mandate.emailVerified &&
    !mandate.blocked &&
    account.role === 'wg_contact'
  ) {
    return {
      ok: true,
      connectorRole: 'contact_point',
      claims: activeClaims,
      gate: null,
    }
  }
  if (account.role === 'admin')
    return { ...empty, claims: mandateClaims, gate: 'operator_required' }
  return { ...empty, claims: mandateClaims, gate: 'not_on_roster' }
}

/**
 * Live connector decision. Mandate eligibility stays in decideEligibility so
 * the authority shadow can keep reporting the mandate gate on its own.
 * A verified individual member receives a separate member key.
 */
export function decideMemberConnector(account) {
  const blocked = (gate) => ({
    ok: false,
    connectorRole: null,
    claims: [],
    gate,
  })
  if (!account) return blocked('not_on_roster')
  if (isDemoEmail(account.email)) return blocked('demo_account')
  if (!accountCanSignIn(account)) return blocked('membership_blocked')
  const entity = account.entity_type || account.entityType
  if (entity && entity !== 'individual') return blocked('not_on_roster')
  const age = account.age_band || account.ageBand
  if (account.under_18 || account.under18 || age === 'under_18') {
    return blocked('membership_blocked')
  }
  const membership = account.membership_status || account.membershipStatus
  if (['expired', 'terminated', 'rejected'].includes(membership)) {
    return blocked('membership_blocked')
  }
  const memberStatus = account.member_status || account.memberStatus
  const hub = account.hub_access_status || account.hubAccessStatus
  if (
    hub !== 'active' ||
    memberStatus !== 'verified' ||
    membership !== 'active'
  ) {
    return blocked('not_verified_member')
  }
  return { ok: true, connectorRole: 'member', claims: [], gate: null }
}

export function decideConnector(account, options) {
  const mandate = decideEligibility(account, options)
  if (mandate.ok) return mandate
  if (
    mandate.gate === 'pending_email' ||
    mandate.gate === 'membership_blocked' ||
    mandate.gate === 'demo_account'
  ) {
    return mandate
  }
  const member = decideMemberConnector(account)
  if (member.ok) return member
  if (
    (mandate.gate === 'not_on_roster' ||
      mandate.gate === 'operator_required') &&
    (member.gate === 'not_verified_member' ||
      member.gate === 'membership_blocked')
  ) {
    return member
  }
  return mandate
}

export function gateForRosterRow(item, account, bodyScopeIds = []) {
  if (!account) return 'no_account'
  const plan = plannedMandateActions(account)
  if (!plan.emailVerified) return 'pending_email'
  if (plan.blocked || !accountCanSignIn(account)) return 'membership_blocked'
  const track = account.membership_track || account.membershipTrack
  const work =
    account.constituency_work_status || account.constituencyWorkStatus
  if (track !== 'constituency_work' || work !== 'active')
    return 'not_constituency_work'
  const scopes = new Set(bodyScopeIds)
  if (item.kind === 'focal_point') {
    return scopes.size ? 'ready' : 'no_body_assignment'
  }
  return scopes.has(item.wgSlug) ? 'ready' : 'no_body_assignment'
}

export function projectJoiners(rows) {
  return {
    joiners: (rows || []).map((row) => ({
      displayName: row.name || '',
      roleInWg: row.role_in_wg || '',
      status: row.status || '',
      joinedAt: row.joined_at || null,
    })),
  }
}

const WHOAMI_KEYS = [
  'accountId',
  'displayName',
  'connectorRole',
  'claims',
  'tools',
]

export function buildWhoami({
  accountId,
  displayName,
  connectorRole,
  claims,
  tools,
}) {
  return {
    accountId,
    displayName,
    connectorRole,
    claims: (claims || []).map((item) => ({
      kind: item.kind,
      wgSlug: item.wgSlug || null,
      wgName: item.wgName || null,
      status: item.status,
    })),
    tools: [...tools],
  }
}

export function whoamiHasPrivateFields(value) {
  const banned = new Set([
    'email',
    'phone',
    'gender',
    'capabilities',
    'nationality',
    'dateOfBirth',
    'date_of_birth',
  ])
  const walk = (node) => {
    if (!node || typeof node !== 'object') return false
    for (const [key, child] of Object.entries(node)) {
      if (banned.has(key)) return true
      if (walk(child)) return true
    }
    return false
  }
  const own = Object.keys(value || {})
  return own.some((key) => !WHOAMI_KEYS.includes(key)) || walk(value)
}

function requirePool() {
  const pool = getPool()
  if (!pool) {
    const error = new Error('Agent keys need the Hub database.')
    error.status = 503
    error.code = 'agent_keys_unavailable'
    throw error
  }
  return pool
}

export async function revokeAgentKeys(accountId, reason, keyId = null) {
  const pool = getPool()
  if (!pool || !accountId) return 0
  const result = await pool.query(
    `UPDATE agent_keys
        SET revoked_at = now(), revoked_reason = $2
      WHERE account_id = $1
        AND revoked_at IS NULL
        AND ($3::uuid IS NULL OR id = $3::uuid)`,
    [accountId, reason, keyId],
  )
  return result.rowCount || 0
}

export async function listAgentKeys(accountId) {
  const pool = requirePool()
  const { rows } = await pool.query(
    `SELECT id, prefix, created_at AS "createdAt", last_used_at AS "lastUsedAt",
            expires_at AS "expiresAt", revoked_at AS "revokedAt"
       FROM agent_keys
      WHERE account_id = $1
      ORDER BY created_at DESC
      LIMIT 20`,
    [accountId],
  )
  return rows
}

export async function createAgentKey(accountId) {
  const pool = requirePool()
  const account = await findAccountById(accountId)
  if (!account) {
    const error = new Error('Sign in to continue.')
    error.status = 401
    error.code = 'unauthorized'
    throw error
  }
  const decision = decideConnector(account)
  if (!decision.ok) {
    const error = new Error('This account cannot connect an agent.')
    error.status = 403
    error.code = 'not_eligible'
    error.gate = decision.gate
    throw error
  }
  if (account.must_change_password) {
    const error = new Error(
      'Change the account password before connecting an agent.',
    )
    error.status = 403
    error.code = 'password_change_required'
    throw error
  }
  const active = await pool.query(
    `SELECT count(*)::int AS n
       FROM agent_keys
      WHERE account_id = $1 AND revoked_at IS NULL AND expires_at > now()`,
    [accountId],
  )
  if (active.rows[0].n >= MAX_ACTIVE_KEYS) {
    const error = new Error('Revoke an existing key before creating another.')
    error.status = 409
    error.code = 'key_limit'
    throw error
  }
  const minted = mintAgentSecret()
  const { rows } = await pool.query(
    `INSERT INTO agent_keys(account_id, token_hash, prefix, credential_epoch, expires_at)
     SELECT id, $2, $3, credential_epoch, now() + interval '90 days'
       FROM hub_accounts
      WHERE id = $1
     RETURNING id, prefix, expires_at AS "expiresAt"`,
    [accountId, minted.tokenHash, minted.prefix],
  )
  return {
    id: rows[0].id,
    key: minted.secret,
    prefix: rows[0].prefix,
    expiresAt: rows[0].expiresAt,
  }
}

export async function revokeOwnAgentKey(accountId, keyId) {
  const pool = requirePool()
  const result = await pool.query(
    `UPDATE agent_keys
        SET revoked_at = now(), revoked_reason = 'revoked'
      WHERE id = $1 AND account_id = $2 AND revoked_at IS NULL
      RETURNING id`,
    [keyId, accountId],
  )
  if (!result.rowCount) {
    const error = new Error('Key not found.')
    error.status = 404
    error.code = 'not_found'
    throw error
  }
}

export async function authenticateAgentKey(secret) {
  const pool = getPool()
  if (!pool) return { status: 'unavailable' }
  const tokenHash = hashAgentKey(secret)
  const { rows } = await pool.query(
    `SELECT k.id AS key_id, k.account_id, k.credential_epoch AS key_epoch,
            k.expires_at, k.revoked_at, a.credential_epoch AS account_epoch,
            a.email, a.name, a.role, a.entity_type, a.hub_access_status,
            a.membership_status, a.membership_track, a.constituency_work_status,
            a.email_verified_at, a.must_change_password, a.member_status,
            a.age_band, a.under_18
       FROM agent_keys k
       JOIN hub_accounts a ON a.id = k.account_id
      WHERE k.token_hash = $1
      LIMIT 1`,
    [tokenHash],
  )
  const row = rows[0]
  if (!row || row.revoked_at || new Date(row.expires_at) <= new Date()) {
    return { status: 'invalid' }
  }
  if (Number(row.key_epoch) !== Number(row.account_epoch)) {
    await revokeAgentKeys(row.account_id, 'epoch_mismatch', row.key_id)
    return { status: 'invalid' }
  }
  const account = {
    id: row.account_id,
    email: row.email,
    name: row.name,
    role: row.role,
    entity_type: row.entity_type,
    hub_access_status: row.hub_access_status,
    membership_status: row.membership_status,
    membership_track: row.membership_track,
    constituency_work_status: row.constituency_work_status,
    email_verified_at: row.email_verified_at,
    member_status: row.member_status,
    age_band: row.age_band,
    under_18: row.under_18,
    credential_epoch: row.account_epoch,
  }
  const decision = decideConnector(account)
  if (!decision.ok) {
    await revokeAgentKeys(account.id, 'eligibility_lost', row.key_id)
    return { status: 'invalid' }
  }
  await pool.query('UPDATE agent_keys SET last_used_at = now() WHERE id = $1', [
    row.key_id,
  ])
  return {
    status: 'ok',
    keyId: row.key_id,
    account,
    decision,
  }
}
