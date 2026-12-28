// Tool handlers for the YOUNGO connector. No Express and no generic HTTP proxy.
import { getPool } from './db.js'
import { recordAudit } from './audit.js'
import { addWgActivity, listWgActivities, listWgJoiners } from './lifecycle.js'
import { findAccountByEmail } from './accounts.js'
import { loadMandateRoster, normalizeMandateEmail } from './mandateRoster.js'
import { WORKING_GROUPS } from '../../shared/workingGroups.js'
import { TASK_FORCE_SLUGS } from '../../shared/taskForces.js'
import {
  authenticateAgentKey,
  buildWhoami,
  gateForRosterRow,
  hitAgentKeyLimit,
  projectJoiners,
  rosterRef,
} from './agentKeys.js'

export const KNOWN_TOOLS = new Set([
  'whoami',
  'list_my_groups',
  'list_wg_activity',
  'add_wg_activity',
  'list_wg_joiners',
  'constituency_status',
  'mandate_gaps',
  'mandate_gap_email',
  'get_wg_briefing',
  'list_wg_updates',
  'propose_wg_update',
  'list_representation',
  'propose_role_claim',
  'propose_meeting',
  'propose_selection',
])

const GROUP_TOOLS = [
  'list_my_groups',
  'list_wg_activity',
  'add_wg_activity',
  'list_wg_joiners',
  'get_wg_briefing',
  'list_wg_updates',
  'propose_wg_update',
]

const MEMBER_TOOLS = [
  'whoami',
  'list_representation',
  'propose_role_claim',
  'propose_meeting',
  'propose_selection',
]

export function toolsFor(decision) {
  if (!decision?.ok) return []
  if (decision.connectorRole === 'member') return [...MEMBER_TOOLS]
  const names = ['whoami']
  if (decision.connectorRole === 'operator') {
    names.push('constituency_status', 'mandate_gaps', 'mandate_gap_email')
  }
  if (decision.connectorRole === 'focal_point')
    names.push('constituency_status')
  const hasGroup = (decision.claims || []).some(
    (item) =>
      item.kind === 'wg_contact' && item.status === 'active' && item.wgSlug,
  )
  if (hasGroup) names.push(...GROUP_TOOLS)
  return names
}

export function classifyTool(name, allowed) {
  if (name === 'describe_tools') return 'describe'
  if (!KNOWN_TOOLS.has(name)) return 'unknown'
  if (!allowed.includes(name)) return 'forbidden'
  return 'allowed'
}

function fail(status, code, message) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function loadCollectiveBrain() {
  return import('./collectiveBrain.js')
}

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
      .join(',')}}`
  }
  return JSON.stringify(value ?? null)
}

function httpUrl(value) {
  if (!value) return null
  try {
    const url = new URL(String(value))
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.toString()
  } catch {
    return null
  }
}

async function groupRole(accountId, wgSlug) {
  const pool = getPool()
  if (!pool)
    throw fail(
      503,
      'agent_keys_unavailable',
      'Agent keys need the Hub database.',
    )
  const { rows } = await pool.query(
    `SELECT role FROM account_assignments
      WHERE account_id = $1
        AND scope_type = 'working_group'
        AND scope_id = $2
        AND role IN ('contact', 'lead')
        AND status = 'active'
        AND starts_at <= now()
        AND (ends_at IS NULL OR ends_at > now())
      LIMIT 1`,
    [accountId, wgSlug],
  )
  return rows[0]?.role || null
}

function activeGroupClaims(decision) {
  return (decision.claims || []).filter(
    (item) =>
      item.kind === 'wg_contact' && item.status === 'active' && item.wgSlug,
  )
}

async function assertGroup(account, decision, wgSlug) {
  const claim = activeGroupClaims(decision).some(
    (item) => item.wgSlug === wgSlug,
  )
  if (!claim)
    throw fail(
      403,
      'forbidden',
      'This working group is outside the signed-in mandate.',
    )
  const role = await groupRole(account.id, wgSlug)
  if (!role)
    throw fail(
      403,
      'forbidden',
      'This working group is outside the signed-in mandate.',
    )
  return role
}

function projectActivity(row) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    url: row.url,
    task_force_slug: row.task_force_slug,
    created_at: row.created_at,
  }
}

async function listMyGroups(account, decision) {
  const groups = []
  for (const claim of activeGroupClaims(decision)) {
    const role = await groupRole(account.id, claim.wgSlug)
    if (!role) continue
    const known = WORKING_GROUPS.find((item) => item.slug === claim.wgSlug)
    groups.push({
      slug: claim.wgSlug,
      name: known?.name || claim.wgName || claim.wgSlug,
      role,
    })
  }
  return { groups }
}

async function withIdempotency(keyId, tool, idempotencyKey, args, work) {
  const pool = getPool()
  const existing = await pool.query(
    `SELECT response FROM agent_idempotency
      WHERE agent_key_id = $1 AND tool = $2 AND idempotency_key = $3`,
    [keyId, tool, idempotencyKey],
  )
  if (existing.rows[0]) {
    const stored = existing.rows[0].response
    if (stable(stored.arguments) !== stable(args)) {
      throw fail(
        409,
        'idempotency_conflict',
        'This idempotency key was already used for a different request.',
      )
    }
    return stored.result
  }
  const result = await work()
  try {
    await pool.query(
      `INSERT INTO agent_idempotency(agent_key_id, tool, idempotency_key, response)
       VALUES ($1, $2, $3, $4)`,
      [keyId, tool, idempotencyKey, { arguments: args, result }],
    )
  } catch (error) {
    if (error.code !== '23505') throw error
    return withIdempotency(
      keyId,
      tool,
      idempotencyKey,
      args,
      async () => result,
    )
  }
  return result
}

async function addActivity(account, decision, args, keyId) {
  const wgSlug = String(args.wgSlug || '')
  await assertGroup(account, decision, wgSlug)
  const idempotencyKey = String(args.idempotencyKey || '')
  if (idempotencyKey.length < 8 || idempotencyKey.length > 80) {
    throw fail(400, 'validation', 'idempotencyKey must be 8 to 80 characters.')
  }
  if (!args.title || !args.kind) {
    throw fail(400, 'validation', 'title and kind are required.')
  }
  const kinds = new Set(['call', 'submission', 'campaign', 'action_point'])
  if (!kinds.has(String(args.kind)))
    throw fail(400, 'validation', 'Invalid activity kind.')
  if (String(args.title).length > 200)
    throw fail(400, 'validation', 'Title is too long.')
  if (args.body && String(args.body).length > 2000) {
    throw fail(400, 'validation', 'Body is too long.')
  }
  if (args.startsAt && Number.isNaN(Date.parse(args.startsAt))) {
    throw fail(400, 'validation', 'Invalid start date.')
  }
  if (args.endsAt && Number.isNaN(Date.parse(args.endsAt))) {
    throw fail(400, 'validation', 'Invalid end date.')
  }
  const taskForceSlug = args.taskForceSlug ? String(args.taskForceSlug) : null
  if (taskForceSlug && !TASK_FORCE_SLUGS.has(taskForceSlug)) {
    throw fail(400, 'validation', 'Unknown task force.')
  }
  if (args.url && !httpUrl(args.url)) {
    throw fail(
      400,
      'validation',
      'Link must be a full http:// or https:// URL.',
    )
  }
  return withIdempotency(
    keyId,
    'add_wg_activity',
    idempotencyKey,
    args,
    async () => {
      const activity = await addWgActivity({
        wgSlug,
        kind: String(args.kind),
        title: String(args.title).slice(0, 200),
        body: args.body ? String(args.body).slice(0, 2000) : null,
        startsAt: args.startsAt || null,
        endsAt: args.endsAt || null,
        url: httpUrl(args.url),
        taskForceSlug,
        createdBy: account.id,
      })
      await recordAudit({
        actorId: account.id,
        agentKeyId: keyId,
        action: 'wg.activity_created',
        targetType: 'wg_activity',
        targetId: activity.id,
        after: projectActivity(activity),
      })
      return { activity: projectActivity(activity) }
    },
  )
}

async function bodyScopesFor(accountIds) {
  const pool = getPool()
  if (!accountIds.length) return new Map()
  const { rows } = await pool.query(
    `SELECT account_id, scope_id
       FROM account_assignments
      WHERE account_id = ANY($1::uuid[])
        AND scope_type = 'body'
        AND status = 'active'
        AND starts_at <= now()
        AND (ends_at IS NULL OR ends_at > now())`,
    [accountIds],
  )
  const map = new Map()
  for (const row of rows) {
    const list = map.get(row.account_id) || []
    list.push(row.scope_id)
    map.set(row.account_id, list)
  }
  return map
}

async function accountsForRoster(roster) {
  const emails = [
    ...new Set(
      roster.map((item) => normalizeMandateEmail(item.email)).filter(Boolean),
    ),
  ]
  const pool = getPool()
  if (!emails.length) return new Map()
  const { rows } = await pool.query(
    `SELECT id, email, name, role, entity_type, hub_access_status, membership_status,
            membership_track, constituency_work_status, email_verified_at
       FROM hub_accounts
      WHERE lower(email) = ANY($1::text[])`,
    [emails],
  )
  return new Map(rows.map((row) => [normalizeMandateEmail(row.email), row]))
}

async function constituencyStatus() {
  const pool = getPool()
  const { rows } = await pool.query(
    `SELECT scope_id, count(DISTINCT account_id)::int AS n
       FROM account_assignments
      WHERE scope_type = 'working_group'
        AND role IN ('contact', 'lead')
        AND status = 'active'
        AND starts_at <= now()
        AND (ends_at IS NULL OR ends_at > now())
      GROUP BY scope_id`,
  )
  const active = new Map(rows.map((row) => [row.scope_id, row.n]))
  const roster = loadMandateRoster().mandates || []
  const accounts = await accountsForRoster(roster)
  const pending = new Map()
  for (const item of roster) {
    if (item.kind !== 'wg_contact' || !item.wgSlug) continue
    const account = accounts.get(normalizeMandateEmail(item.email))
    if (!account || account.email_verified_at) continue
    pending.set(item.wgSlug, (pending.get(item.wgSlug) || 0) + 1)
  }
  return {
    groups: WORKING_GROUPS.map((group) => ({
      slug: group.slug,
      name: group.name,
      activeContacts: active.get(group.slug) || 0,
      pendingEmailClaims: pending.get(group.slug) || 0,
    })),
  }
}

async function mandateGaps(account, keyId) {
  const roster = loadMandateRoster().mandates || []
  const accounts = await accountsForRoster(roster)
  const scopes = await bodyScopesFor(
    [...accounts.values()].map((item) => item.id),
  )
  const gaps = roster.map((item) => {
    const match = accounts.get(normalizeMandateEmail(item.email))
    return {
      ref: rosterRef(item.email),
      name: item.name,
      kind: item.kind,
      wgSlug: item.wgSlug,
      wgName: item.wgName,
      gate: gateForRosterRow(item, match, scopes.get(match?.id) || []),
    }
  })
  await recordAudit({
    actorId: account.id,
    agentKeyId: keyId,
    action: 'agent.mandate_gaps_read',
    targetType: 'agent_key',
    targetId: keyId,
  })
  return { gaps }
}

async function mandateGapEmail(account, keyId, args) {
  const ref = String(args.ref || '')
  if (!/^[0-9a-f]{16}$/.test(ref))
    throw fail(404, 'not_found', 'Unknown roster reference.')
  if (hitAgentKeyLimit(`gap-email:${keyId}`, 10, 60 * 60 * 1000)) {
    throw fail(
      429,
      'rate_limited',
      'Too many requests. Please wait and try again.',
    )
  }
  const matches = (loadMandateRoster().mandates || []).filter(
    (item) => rosterRef(item.email) === ref,
  )
  const emails = [
    ...new Set(matches.map((item) => normalizeMandateEmail(item.email))),
  ]
  if (emails.length !== 1)
    throw fail(404, 'not_found', 'Unknown roster reference.')
  const accountRow = await findAccountByEmail(emails[0])
  const scopes = accountRow ? await bodyScopesFor([accountRow.id]) : new Map()
  await recordAudit({
    actorId: account.id,
    agentKeyId: keyId,
    action: 'agent.mandate_gap_email_read',
    targetType: 'mandate_ref',
    targetId: ref,
  })
  return {
    ref,
    email: emails[0],
    gate: gateForRosterRow(
      matches[0],
      accountRow,
      scopes.get(accountRow?.id) || [],
    ),
  }
}

export async function performTool({ tool, args = {}, auth }) {
  const allowed = toolsFor(auth.decision)
  const kind = classifyTool(tool, allowed)
  if (kind === 'unknown') throw fail(404, 'unknown_tool', 'Unknown tool.')
  if (kind === 'forbidden')
    throw fail(403, 'forbidden', 'This tool is not available for this account.')
  if (kind === 'describe') return { tools: allowed }
  if (tool === 'whoami') {
    return buildWhoami({
      accountId: auth.account.id,
      displayName: auth.account.name,
      connectorRole: auth.decision.connectorRole,
      claims: auth.decision.claims,
      tools: allowed,
    })
  }
  if (tool === 'list_my_groups')
    return listMyGroups(auth.account, auth.decision)
  if (tool === 'list_wg_activity') {
    await assertGroup(auth.account, auth.decision, String(args.wgSlug || ''))
    const items = await listWgActivities(String(args.wgSlug))
    return { items: items.map(projectActivity) }
  }
  if (tool === 'add_wg_activity') {
    return addActivity(auth.account, auth.decision, args, auth.keyId)
  }
  if (tool === 'list_wg_joiners') {
    const wgSlug = String(args.wgSlug || '')
    await assertGroup(auth.account, auth.decision, wgSlug)
    return projectJoiners(await listWgJoiners(wgSlug))
  }
  if (tool === 'constituency_status') return constituencyStatus()
  if (tool === 'mandate_gaps') return mandateGaps(auth.account, auth.keyId)
  if (tool === 'mandate_gap_email') {
    return mandateGapEmail(auth.account, auth.keyId, args)
  }
  if (tool === 'get_wg_briefing') {
    const wgSlug = String(args.wgSlug || '')
    await assertGroup(auth.account, auth.decision, wgSlug)
    const { getBriefing } = await loadCollectiveBrain()
    return getBriefing({ wgSlug, accountId: auth.account.id })
  }
  if (tool === 'list_wg_updates') {
    const wgSlug = String(args.wgSlug || '')
    await assertGroup(auth.account, auth.decision, wgSlug)
    const { listUpdates } = await loadCollectiveBrain()
    return listUpdates({
      wgSlug,
      accountId: auth.account.id,
      limit: args.limit,
    })
  }
  if (tool === 'propose_wg_update') {
    if (!args.idempotencyKey) {
      throw fail(400, 'validation', 'idempotencyKey is required.')
    }
    const wgSlug = String(args.wgSlug || '')
    await assertGroup(auth.account, auth.decision, wgSlug)
    const { proposeUpdate } = await loadCollectiveBrain()
    try {
      return await proposeUpdate({
        wgSlug,
        baseVersionId: args.baseVersionId || null,
        reportingPeriod: args.reportingPeriod,
        claims: args.claims,
        workItems: args.workItems || [],
        actorAccountId: auth.account.id,
        agentKeyId: auth.keyId,
        idempotencyKey: args.idempotencyKey,
      })
    } catch (error) {
      if (error?.status && error?.code) {
        throw fail(error.status, error.code, error.message)
      }
      throw error
    }
  }
  if (
    tool === 'list_representation' ||
    tool === 'propose_role_claim' ||
    tool === 'propose_meeting' ||
    tool === 'propose_selection'
  ) {
    const representation = await import('./representation.js')
    if (tool === 'list_representation') return representation.publicPortal()
    if (tool === 'propose_role_claim') {
      return representation.proposeRoleClaim(auth.account, args)
    }
    if (tool === 'propose_meeting') {
      return representation.proposeMeeting(auth.account, args)
    }
    return representation.proposeSelection(auth.account, args)
  }
  throw fail(404, 'unknown_tool', 'Unknown tool.')
}

export async function callAgentTool({ tool, args, secret }) {
  const auth = await authenticateAgentKey(secret)
  if (auth.status === 'unavailable') {
    throw fail(
      503,
      'agent_keys_unavailable',
      'Agent keys need the Hub database.',
    )
  }
  if (auth.status !== 'ok') {
    throw fail(401, 'agent_key_invalid', 'This agent key is not valid.')
  }
  return performTool({ tool, args, auth })
}
