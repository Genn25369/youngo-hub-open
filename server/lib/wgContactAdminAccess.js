// Admin reading of working-group contact messages, with permission for
// messages of mandate holders.
//
// Mandate holder (for this rule): an active account that holds a YOUNGO
// mandate beyond the working-group Contact Point role:
//   * platform role focal_point (migration 010: "platform mandate holders");
//   * an active body assignment as Operational Team liaison, coordinator or
//     council representative;
//   * a confirmed constituency role claim as liaison, coordinator, council
//     representative or GCT member.
// Working-group Contact Points are not counted on their own: every message is
// addressed to them, so counting them would protect every message and leave
// admins nothing to read directly.
//
// A message is protected when its sender or any current Contact Point/Lead of
// its group is a mandate holder. The mandate holders involved (the sender if
// one, otherwise those Contact Points/Leads) decide the admin's request.
//
// Admins never receive subject, body, reply or names of a protected message
// before a grant. Grants cover one message for one admin, last 7 days, and
// can be revoked. Audit entries carry ids and states only, never message text.
import { getPool } from './db.js'
import { groupName } from './store.js'
import { createInboxNotification } from './notifications/inbox.js'
import { contactError, listWgContactPoints } from './wgContactRequests.js'

export const GRANT_DAYS = 7
const UUID = /^[0-9a-f-]{36}$/i

function database() {
  const pool = getPool()
  if (!pool)
    throw contactError(
      503,
      'storage_unavailable',
      'Admin access to contact messages needs the Hub database.',
    )
  return pool
}

const iso = (value) =>
  value instanceof Date ? value.toISOString() : value || null

/** Which of these accounts are mandate holders. Returns a Set of ids. */
export async function mandateHolderIds(accountIds) {
  const ids = [...new Set((accountIds || []).filter((id) => UUID.test(id)))]
  if (!ids.length) return new Set()
  const { rows } = await database().query(
    `SELECT a.id FROM hub_accounts a
     WHERE a.id = ANY($1::uuid[])
       AND a.hub_access_status = 'active'
       AND (
         a.role = 'focal_point'
         OR EXISTS (
           SELECT 1 FROM account_assignments s
           WHERE s.account_id = a.id AND s.scope_type = 'body'
             AND s.role IN ('liaison', 'coordinator', 'council_representative')
             AND s.status = 'active' AND s.starts_at <= now()
             AND (s.ends_at IS NULL OR s.ends_at > now())
         )
         OR EXISTS (
           SELECT 1 FROM constituency_role_claims c
           WHERE c.account_id = a.id AND c.status = 'confirmed'
             AND c.kind IN ('liaison', 'coordinator', 'council_representative', 'gct_member')
         )
       )`,
    [ids],
  )
  return new Set(rows.map((row) => row.id))
}

async function displayNames(ids) {
  if (!ids.length) return new Map()
  const { rows } = await database().query(
    `SELECT a.id, COALESCE(NULLIF(p.display_name, ''), a.name) AS name
     FROM hub_accounts a LEFT JOIN member_profiles p ON p.account_id = a.id
     WHERE a.id = ANY($1::uuid[])`,
    [ids],
  )
  return new Map(rows.map((row) => [row.id, row.name]))
}

const SELECT_MESSAGE = `
  SELECT r.*,
         COALESCE(NULLIF(rp.display_name, ''), ra.name) AS requester_name,
         COALESCE(NULLIF(cp.display_name, ''), ca.name) AS replier_name
  FROM wg_contact_requests r
  JOIN hub_accounts ra ON ra.id = r.requester_account_id
  LEFT JOIN member_profiles rp ON rp.account_id = r.requester_account_id
  LEFT JOIN hub_accounts ca ON ca.id = r.replied_by
  LEFT JOIN member_profiles cp ON cp.account_id = r.replied_by`

async function loadMessage(id) {
  if (!UUID.test(String(id))) return null
  const { rows } = await database().query(`${SELECT_MESSAGE} WHERE r.id = $1`, [
    id,
  ])
  return rows[0] || null
}

/**
 * Protection of one message: { protected, approvers: [ids], basis }.
 * basis: 'sender', 'contact_points', or null.
 */
async function protectionOf(message, contactCache = new Map()) {
  if (!contactCache.has(message.wg_slug))
    contactCache.set(
      message.wg_slug,
      (await listWgContactPoints(message.wg_slug)).map((point) => point.id),
    )
  const contactIds = contactCache.get(message.wg_slug)
  const holders = await mandateHolderIds([
    message.requester_account_id,
    ...contactIds,
  ])
  if (holders.has(message.requester_account_id))
    return {
      protected: true,
      basis: 'sender',
      approvers: [message.requester_account_id],
    }
  const contactHolders = contactIds.filter((id) => holders.has(id))
  if (contactHolders.length)
    return {
      protected: true,
      basis: 'contact_points',
      approvers: contactHolders,
    }
  return { protected: false, basis: null, approvers: [] }
}

async function latestAccess(messageId, adminId) {
  const { rows } = await database().query(
    `SELECT * FROM wg_contact_access_requests
     WHERE contact_request_id = $1 AND admin_account_id = $2
     ORDER BY created_at DESC LIMIT 1`,
    [messageId, adminId],
  )
  return rows[0] || null
}

/** Effective state of an admin's latest access request. */
function accessState(row, now = new Date()) {
  if (!row) return 'none'
  if (
    row.status === 'granted' &&
    row.grant_expires_at &&
    new Date(row.grant_expires_at) <= now
  )
    return 'expired'
  return row.status
}

function messageContent(row) {
  return {
    kind: row.kind,
    subject: row.subject,
    body: row.body,
    status: row.status,
    from: { name: row.requester_name },
    reply: row.reply_body
      ? {
          body: row.reply_body,
          byName: row.replier_name || 'Contact Point',
          at: iso(row.replied_at),
        }
      : null,
  }
}

function baseView(row) {
  return {
    id: row.id,
    workingGroup: { slug: row.wg_slug, name: groupName(row.wg_slug) },
    createdAt: iso(row.created_at),
  }
}

/** Admin list: protected messages appear only as group, date and state. */
export async function listMessagesForAdmin({ admin }) {
  const { rows } = await database().query(
    `${SELECT_MESSAGE} ORDER BY r.created_at DESC LIMIT 100`,
  )
  const cache = new Map()
  const items = []
  const readIds = []
  for (const row of rows) {
    const protection = await protectionOf(row, cache)
    if (!protection.protected) {
      readIds.push(row.id)
      items.push({ ...baseView(row), protected: false, ...messageContent(row) })
      continue
    }
    const access = await latestAccess(row.id, admin.id)
    const state = accessState(access)
    const item = {
      ...baseView(row),
      protected: true,
      protectedBecause: protection.basis,
      access: {
        state,
        requestId: access?.id || null,
        expiresAt: state === 'granted' ? iso(access.grant_expires_at) : null,
      },
    }
    if (state === 'granted') {
      readIds.push(row.id)
      Object.assign(item, messageContent(row))
    }
    items.push(item)
  }
  return { items, readIds, grantDays: GRANT_DAYS }
}

/** Admin opens one message. Throws 403 when it is protected without a grant. */
export async function readMessageAsAdmin({ admin, id }) {
  const row = await loadMessage(id)
  if (!row) throw contactError(404, 'not_found', 'Message not found.')
  const protection = await protectionOf(row)
  if (!protection.protected)
    return {
      item: { ...baseView(row), protected: false, ...messageContent(row) },
      via: 'direct',
    }
  const access = await latestAccess(row.id, admin.id)
  if (accessState(access) !== 'granted')
    throw contactError(
      403,
      'permission_required',
      'This message is protected because a mandate holder is involved. Ask the mandate holder for permission first.',
    )
  return {
    item: {
      ...baseView(row),
      protected: true,
      access: { state: 'granted', expiresAt: iso(access.grant_expires_at) },
      ...messageContent(row),
    },
    via: 'grant',
    accessRequestId: access.id,
  }
}

export function cleanReason(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

export async function requestAccess({ admin, id, reason }) {
  const text = cleanReason(reason)
  if (text.length < 5 || text.length > 500)
    throw contactError(400, 'validation', 'Please check the reason.', {
      fields: { reason: 'Give a short reason (5 to 500 characters).' },
    })
  const row = await loadMessage(id)
  if (!row) throw contactError(404, 'not_found', 'Message not found.')
  const protection = await protectionOf(row)
  if (!protection.protected)
    throw contactError(
      409,
      'not_protected',
      'This message is not protected. You can read it directly.',
    )
  const approvers = protection.approvers.filter((holder) => holder !== admin.id)
  if (!approvers.length)
    throw contactError(
      409,
      'no_approver',
      'No other mandate holder can decide this request.',
    )
  const latest = await latestAccess(row.id, admin.id)
  const state = accessState(latest)
  if (state === 'pending' || state === 'granted')
    throw contactError(
      409,
      'already_requested',
      state === 'pending'
        ? 'You already asked. The mandate holder has not decided yet.'
        : 'You already have permission to read this message.',
    )
  const {
    rows: [created],
  } = await database().query(
    `INSERT INTO wg_contact_access_requests
       (contact_request_id, admin_account_id, reason, approver_account_ids)
     VALUES ($1, $2, $3, $4::uuid[]) RETURNING *`,
    [row.id, admin.id, text, approvers],
  )
  const names = await displayNames([admin.id])
  const wg = groupName(row.wg_slug) || row.wg_slug
  for (const holder of approvers) {
    await createInboxNotification({
      accountId: holder,
      category: 'action_point',
      kind: 'wg_contact_access_request',
      title: `Permission request: admin access to a ${wg} message`,
      body: `${names.get(admin.id) || 'An admin'} asks to read a message of yours. Grant or deny in the Hub.`,
      scopeLabel: wg,
      actionUrl: `/groups/${row.wg_slug}#contact-access`,
      actionLabel: 'Review request',
      sourceType: 'wg_contact_access_request',
      sourceId: created.id,
      deduplicationKey: `wg_contact_access_request:${created.id}:${holder}`,
      actorId: admin.id,
    })
  }
  return {
    request: {
      id: created.id,
      state: 'pending',
      createdAt: iso(created.created_at),
    },
    approvers: approvers.length,
    messageId: row.id,
  }
}

async function loadAccess(id) {
  if (!UUID.test(String(id))) return null
  const { rows } = await database().query(
    'SELECT * FROM wg_contact_access_requests WHERE id = $1',
    [id],
  )
  return rows[0] || null
}

/** Requests a mandate holder is asked to decide, or has granted. */
export async function listAccessForMandateHolder({ account }) {
  const { rows } = await database().query(
    `SELECT ar.*, r.wg_slug, r.kind, r.subject, r.created_at AS message_created_at
     FROM wg_contact_access_requests ar
     JOIN wg_contact_requests r ON r.id = ar.contact_request_id
     WHERE $1::uuid = ANY(ar.approver_account_ids)
     ORDER BY (ar.status = 'pending') DESC, ar.created_at DESC LIMIT 50`,
    [account.id],
  )
  const names = await displayNames(rows.map((row) => row.admin_account_id))
  return rows.map((row) => ({
    id: row.id,
    state: accessState(row),
    reason: row.reason,
    admin: { name: names.get(row.admin_account_id) || 'Admin' },
    workingGroup: { slug: row.wg_slug, name: groupName(row.wg_slug) },
    message: {
      id: row.contact_request_id,
      kind: row.kind,
      subject: row.subject,
      createdAt: iso(row.message_created_at),
    },
    createdAt: iso(row.created_at),
    decidedAt: iso(row.decided_at),
    expiresAt: iso(row.grant_expires_at),
    grantDays: GRANT_DAYS,
  }))
}

async function requireApprover(access, account) {
  if (!access || !access.approver_account_ids.includes(account.id))
    throw contactError(404, 'not_found', 'Permission request not found.')
  const holders = await mandateHolderIds([account.id])
  if (!holders.has(account.id))
    throw contactError(
      403,
      'forbidden',
      'Only the mandate holders involved can decide this request.',
    )
}

export async function decideAccess({ account, id, decision }) {
  if (!['grant', 'deny'].includes(decision))
    throw contactError(400, 'validation', 'Choose grant or deny.', {
      fields: { decision: 'Choose grant or deny.' },
    })
  const access = await loadAccess(id)
  await requireApprover(access, account)
  if (access.status !== 'pending')
    throw contactError(
      409,
      'already_decided',
      'This request has already been decided.',
    )
  const status = decision === 'grant' ? 'granted' : 'denied'
  const { rows } = await database().query(
    `UPDATE wg_contact_access_requests
     SET status = $2, decided_by = $3, decided_at = now(),
         grant_expires_at = CASE WHEN $2 = 'granted'
           THEN now() + ($4 || ' days')::interval ELSE NULL END
     WHERE id = $1 AND status = 'pending' RETURNING *`,
    [id, status, account.id, String(GRANT_DAYS)],
  )
  if (!rows[0])
    throw contactError(
      409,
      'already_decided',
      'This request has already been decided.',
    )
  await notifyAdmin(rows[0], account.id, status)
  return {
    before: access.status,
    request: rows[0],
    messageId: access.contact_request_id,
  }
}

export async function revokeAccess({ account, id }) {
  const access = await loadAccess(id)
  await requireApprover(access, account)
  if (accessState(access) !== 'granted')
    throw contactError(
      409,
      'not_granted',
      'Only an active grant can be revoked.',
    )
  const { rows } = await database().query(
    `UPDATE wg_contact_access_requests
     SET status = 'revoked', revoked_by = $2, revoked_at = now()
     WHERE id = $1 AND status = 'granted' RETURNING *`,
    [id, account.id],
  )
  if (!rows[0])
    throw contactError(
      409,
      'not_granted',
      'Only an active grant can be revoked.',
    )
  await notifyAdmin(rows[0], account.id, 'revoked')
  return {
    before: access.status,
    request: rows[0],
    messageId: access.contact_request_id,
  }
}

async function notifyAdmin(access, actorId, state) {
  const message = await loadMessage(access.contact_request_id)
  const wg = groupName(message?.wg_slug) || message?.wg_slug || 'working group'
  const text = {
    granted: `granted for ${GRANT_DAYS} days`,
    denied: 'denied',
    revoked: 'revoked',
  }[state]
  await createInboxNotification({
    accountId: access.admin_account_id,
    category: 'action_point',
    kind: 'wg_contact_access_decision',
    title: `Your request to read a ${wg} message was ${text}`,
    body: 'Open Admin · Working-group contact messages.',
    scopeLabel: wg,
    actionUrl: '/admin#wg-contact-messages',
    actionLabel: 'Open admin view',
    sourceType: 'wg_contact_access_request',
    sourceId: access.id,
    deduplicationKey: `wg_contact_access_decision:${access.id}:${state}`,
    actorId,
  })
}
