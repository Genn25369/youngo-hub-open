// Unsubscribe from all YOUNGO constituency mailings, with reversible removal
// from YOUNGO membership (the Hub is the membership register).
//
// Rule (the owner, 10 Dec 2026): someone who unsubscribes from constituency
// mailings leaves YOUNGO membership. Role holders (admin, focal point, WG
// contact or lead, team roles, confirmed constituency roles, staff domains,
// demo accounts) are never removed automatically; they are suppressed and
// recorded as held for an admin decision.
import { getPool } from './db.js'
import { recordAudit } from './audit.js'
import { canonicalMailbox } from '../../shared/mailAddress.js'
import { suppressExternalAddress, upsertDestination } from './mailExternal.js'
import { constituencyUnsubscribeUrl } from './notifications/unsubscribe.js'
import {
  removeFromVerifiedList,
  restoreUnsubscribedToVerifiedList,
} from './verifiedMembers.js'

export const UNSUBSCRIBE_REMOVAL_REASON =
  'Resigned: unsubscribed from YOUNGO constituency mailings'
const ENDED = ['expired', 'terminated', 'rejected']
const STAFF_DOMAINS = /@(unmgcy\.org|youngohub\.org)$/i
const DEMO = /@(youngo\.demo|example\.(org|com|invalid))$/i

export function constituencyAddressKey(address) {
  const canonical = canonicalMailbox(address)
  return (
    canonical ||
    String(address || '')
      .trim()
      .toLowerCase()
  )
}

/** Reasons an account must not be removed automatically ('' = none). */
export async function roleHolderReasons(client, account) {
  const why = []
  if (account.role && account.role !== 'member')
    why.push(`role:${account.role}`)
  if (account.team_roles?.length)
    why.push(`team_roles:${account.team_roles.join('+')}`)
  const email = String(account.email || '')
  if (STAFF_DOMAINS.test(email)) why.push('staff_domain')
  if (DEMO.test(email) || /^(codex-|consent-test)/i.test(email))
    why.push('demo_or_test_account')
  const { rows } = await client.query(
    `SELECT
       (SELECT string_agg(scope_type||':'||scope_id||':'||role, '|')
          FROM account_assignments
         WHERE account_id = $1 AND status = 'active'
           AND (scope_type <> 'working_group' OR role <> 'member')) AS assignments,
       (SELECT string_agg(wg_slug||':'||role_in_wg, '|')
          FROM wg_workspace_progress
         WHERE account_id = $1 AND role_in_wg IN ('contact','lead')) AS wg_roles,
       (SELECT string_agg(kind||':'||body_slug, '|')
          FROM constituency_role_claims
         WHERE account_id = $1 AND status IN ('claimed','confirmed')) AS claims`,
    [account.id],
  )
  if (rows[0]?.assignments) why.push(`assignments:${rows[0].assignments}`)
  if (rows[0]?.wg_roles) why.push(`wg_roles:${rows[0].wg_roles}`)
  if (rows[0]?.claims) why.push(`constituency_roles:${rows[0].claims}`)
  return why.join('; ')
}

async function accountForAddress(client, addressKey, lock = false) {
  const { rows } = await client.query(
    `SELECT id, email, role, team_roles, membership_status, hub_access_status,
            membership_ended_at, membership_end_reason, constituency_work_status
       FROM hub_accounts WHERE lower(email) = $1
       ${lock ? 'FOR UPDATE' : ''}`,
    [addressKey],
  )
  return rows[0] || null
}

/**
 * Reversibly remove one account from membership. Must run inside a
 * transaction on `client`. Returns { action, removalId, holdReason }.
 */
export async function removeMembershipForUnsubscribe(
  client,
  account,
  { source, actorId = null, reason = UNSUBSCRIBE_REMOVAL_REASON } = {},
) {
  if (ENDED.includes(account.membership_status))
    return { action: 'already_ended', removalId: null, holdReason: '' }
  const holdReason = await roleHolderReasons(client, account)
  if (holdReason)
    return { action: 'held_role_holder', removalId: null, holdReason }
  const previous = {
    membership_status: account.membership_status,
    hub_access_status: account.hub_access_status,
    membership_ended_at: account.membership_ended_at,
    membership_end_reason: account.membership_end_reason,
    constituency_work_status: account.constituency_work_status,
  }
  const wg = await client.query(
    `DELETE FROM wg_workspace_progress WHERE account_id = $1
     RETURNING account_id, wg_slug, presentation_ok, rules_ok, unlocked_at,
               joined_at, role_in_wg, status`,
    [account.id],
  )
  const assignments = await client.query(
    `UPDATE account_assignments
        SET status = 'inactive', ends_at = now(), updated_at = now()
      WHERE account_id = $1 AND scope_type = 'working_group' AND status = 'active'
      RETURNING id`,
    [account.id],
  )
  const { rows } = await client.query(
    `INSERT INTO membership_removals(
       account_id, reason, source, previous, wg_rows, assignment_ids, removed_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [
      account.id,
      reason,
      source,
      JSON.stringify(previous),
      JSON.stringify(wg.rows),
      assignments.rows.map((row) => row.id),
      actorId,
    ],
  )
  await client.query(
    `UPDATE hub_accounts
        SET membership_status = 'terminated', hub_access_status = 'suspended',
            membership_ended_at = now(), membership_end_reason = $2
      WHERE id = $1`,
    [account.id, reason],
  )
  await client.query('DELETE FROM hub_sessions WHERE account_id = $1', [
    account.id,
  ])
  await client.query(
    `UPDATE agent_keys SET revoked_at = now(), revoked_reason = 'membership_closed'
      WHERE account_id = $1 AND revoked_at IS NULL`,
    [account.id],
  )
  await recordAudit({
    client,
    actorId,
    action: 'membership.removed_unsubscribe',
    targetType: 'hub_account',
    targetId: account.id,
    before: previous,
    after: {
      membership_status: 'terminated',
      hub_access_status: 'suspended',
      removal_id: rows[0].id,
      working_groups_ended: wg.rowCount,
      assignments_ended: assignments.rowCount,
      source,
    },
    reason,
  })
  return { action: 'removed', removalId: rows[0].id, holdReason: '' }
}

/** Undo an open removal for an account. Runs inside a transaction. */
export async function restoreMembershipRemoval(
  client,
  accountId,
  { source, actorId = null } = {},
) {
  const { rows } = await client.query(
    `SELECT * FROM membership_removals
      WHERE account_id = $1 AND restored_at IS NULL FOR UPDATE`,
    [accountId],
  )
  const removal = rows[0]
  if (!removal) return { restored: false, reason: 'no_open_removal' }
  const current = (
    await client.query(
      `SELECT membership_status, membership_end_reason FROM hub_accounts
        WHERE id = $1 FOR UPDATE`,
      [accountId],
    )
  ).rows[0]
  // Only undo our own change. A later admin decision wins.
  if (
    !current ||
    current.membership_status !== 'terminated' ||
    current.membership_end_reason !== removal.reason
  )
    return { restored: false, reason: 'status_changed_since_removal' }
  const p = removal.previous
  await client.query(
    `UPDATE hub_accounts
        SET membership_status = $2, hub_access_status = $3,
            membership_ended_at = $4, membership_end_reason = $5,
            constituency_work_status = $6
      WHERE id = $1`,
    [
      accountId,
      p.membership_status,
      p.hub_access_status,
      p.membership_ended_at,
      p.membership_end_reason,
      p.constituency_work_status,
    ],
  )
  for (const wg of removal.wg_rows || []) {
    await client.query(
      `INSERT INTO wg_workspace_progress(
         account_id, wg_slug, presentation_ok, rules_ok, unlocked_at,
         joined_at, role_in_wg, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (account_id, wg_slug) DO NOTHING`,
      [
        accountId,
        wg.wg_slug,
        wg.presentation_ok,
        wg.rules_ok,
        wg.unlocked_at,
        wg.joined_at,
        wg.role_in_wg,
        wg.status,
      ],
    )
  }
  if (removal.assignment_ids?.length)
    await client.query(
      `UPDATE account_assignments
          SET status = 'active', ends_at = NULL, updated_at = now()
        WHERE id = ANY($1::uuid[]) AND status = 'inactive'`,
      [removal.assignment_ids],
    )
  await client.query(
    `UPDATE membership_removals
        SET restored_at = now(), restored_by = $2, restore_source = $3
      WHERE id = $1`,
    [removal.id, actorId, source],
  )
  await recordAudit({
    client,
    actorId,
    action: 'membership.removal_restored',
    targetType: 'hub_account',
    targetId: accountId,
    before: { membership_status: 'terminated', removal_id: removal.id },
    after: p,
    reason: `Restored (${source})`,
  })
  return { restored: true, removalId: removal.id }
}

async function addressForDestination(client, destinationId) {
  const { rows } = await client.query(
    'SELECT address_key FROM mail_external_destinations WHERE id = $1',
    [destinationId],
  )
  return rows[0]?.address_key || null
}

async function inTransaction(fn) {
  const pool = getPool()
  if (!pool) throw new Error('Unsubscribe needs the database.')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

/**
 * Unsubscribe one address from every constituency mailing.
 * keepMembership: the person asked to stop emails but stay a member.
 */
export async function unsubscribeFromConstituency({
  destinationId = null,
  address = null,
  source,
  method = '',
  keepMembership = false,
  requestedAt = null,
  actorId = null,
  requestId = null,
}) {
  return inTransaction(async (client) => {
    const addressKey = address
      ? constituencyAddressKey(address)
      : await addressForDestination(client, destinationId)
    if (!addressKey) return { ok: false, reason: 'unknown_destination' }
    await suppressExternalAddress({
      client,
      addressKey,
      scope: 'global',
      reason: 'manual',
      createdBy: actorId,
    })
    const account = await accountForAddress(client, addressKey, true)
    let outcome = { action: 'no_hub_account', removalId: null, holdReason: '' }
    if (account && keepMembership)
      outcome = ENDED.includes(account.membership_status)
        ? { action: 'already_ended', removalId: null, holdReason: '' }
        : { action: 'kept_at_request', removalId: null, holdReason: '' }
    else if (account)
      outcome = await removeMembershipForUnsubscribe(client, account, {
        source,
        actorId,
      })
    const { rows } = await client.query(
      `INSERT INTO mail_unsubscribe_register(
         address_key, account_id, source, method, requested_at,
         membership_action, removal_id, hold_reason
       ) VALUES ($1,$2,$3,$4,COALESCE($5::timestamptz, now()),$6,$7,$8)
       RETURNING id`,
      [
        addressKey,
        account?.id || null,
        source,
        method,
        requestedAt,
        outcome.action,
        outcome.removalId,
        outcome.holdReason,
      ],
    )
    // Keep the verified membership list current (the owner, 16 Dec 2026): an
    // unsubscribe takes the address off it, unless the person asked to stay
    // a member.
    const verifiedListRemoved = keepMembership
      ? false
      : await removeFromVerifiedList(client, addressKey, {
          kind: 'unsubscribed',
          reason: 'Unsubscribed from YOUNGO constituency mailings',
          source,
          requestedAt,
        })
    await recordAudit({
      client,
      actorId,
      action: 'mail.constituency_unsubscribe',
      targetType: 'mail_unsubscribe_register',
      targetId: rows[0].id,
      after: {
        source,
        membership_action: outcome.action,
        verified_list_removed: verifiedListRemoved,
      },
      requestId,
    })
    return {
      ok: true,
      verifiedListRemoved,
      registerId: rows[0].id,
      hasAccount: Boolean(account),
      action: outcome.action,
      holdReason: outcome.holdReason,
      membershipStatus: account?.membership_status || null,
    }
  })
}

/** "Keep my membership" after an unsubscribe removed it. */
export async function keepMembershipAfterUnsubscribe({
  destinationId,
  requestId = null,
}) {
  return inTransaction(async (client) => {
    const addressKey = await addressForDestination(client, destinationId)
    if (!addressKey) return { ok: false, reason: 'unknown_destination' }
    const account = await accountForAddress(client, addressKey, false)
    if (!account) return { ok: false, reason: 'no_hub_account' }
    const restored = await restoreMembershipRemoval(client, account.id, {
      source: 'unsubscribe_page',
    })
    // Staying a member puts them back on the verified list too.
    if (restored.restored)
      await restoreUnsubscribedToVerifiedList(client, addressKey)
    if (restored.restored)
      await client.query(
        `INSERT INTO mail_unsubscribe_register(
           address_key, account_id, source, membership_action, removal_id, note
         ) VALUES ($1,$2,'unsubscribe_page','restored_at_request',$3,
                   'Chose to keep membership; still unsubscribed from mailings')`,
        [addressKey, account.id, restored.removalId],
      )
    await recordAudit({
      client,
      actorId: null,
      action: 'membership.keep_after_unsubscribe',
      targetType: 'hub_account',
      targetId: account.id,
      after: { restored: restored.restored, reason: restored.reason || null },
      requestId,
    })
    return { ok: restored.restored, reason: restored.reason || null }
  })
}

/** Page state for a token: is there a Hub account, is it already removed? */
export async function constituencyUnsubscribeState(destinationId) {
  const pool = getPool()
  if (!pool) return null
  const addressKey = await addressForDestination(pool, destinationId)
  if (!addressKey) return null
  const account = await accountForAddress(pool, addressKey, false)
  const suppressed =
    (
      await pool.query(
        `SELECT 1 FROM mail_external_suppressions
        WHERE address_key = $1 AND scope = 'global' LIMIT 1`,
        [addressKey],
      )
    ).rowCount > 0
  let openRemoval = false
  let holdReason = ''
  if (account) {
    openRemoval =
      (
        await pool.query(
          `SELECT 1 FROM membership_removals
            WHERE account_id = $1 AND restored_at IS NULL LIMIT 1`,
          [account.id],
        )
      ).rowCount > 0
    holdReason = await roleHolderReasons(pool, account)
  }
  return {
    addressKey,
    suppressed,
    hasAccount: Boolean(account),
    membershipEnded: account
      ? ENDED.includes(account.membership_status)
      : false,
    openRemoval,
    roleHolder: Boolean(holdReason),
  }
}

/**
 * For senders: the per-recipient unsubscribe URL and RFC 8058 headers.
 * Creates (or reuses) the protected destination row for the address.
 */
export async function constituencyUnsubscribeFor(
  client,
  address,
  env = process.env,
) {
  const addressKey = constituencyAddressKey(address)
  const destinationId = await upsertDestination(client, addressKey)
  const url = constituencyUnsubscribeUrl(destinationId, env)
  return {
    url,
    headers: {
      'List-Unsubscribe': `<${url}>, <mailto:contact@youngohub.org?subject=${encodeURIComponent(`Unsubscribe ${addressKey}`)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  }
}
