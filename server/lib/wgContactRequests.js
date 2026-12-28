// Working-group contact points and the in-app messages members send them.
//
// Who the Contact Points are: active working-group assignments (the source
// authorization uses) plus active Contact Point/Lead workspace roles, so a
// Contact Point appears whichever of the two records names them.
//
// Privacy: only display name, duty role, and (when the profile is shared with
// members) pronouns and photo leave this module. Email addresses, phone
// numbers and channel handles are never selected. Message text is readable by
// the requester and the group's Contact Points only, and is never written to
// the audit trail or to notification bodies beyond the subject line.
import { getPool } from './db.js'
import { accountPhotoUrl } from './accounts.js'
import { groupName } from './store.js'
import { listMemberPeople } from './memberProfiles.js'
import { createInboxNotification } from './notifications/inbox.js'
import { wgDutyRoleLabel } from '../../shared/taskForces.js'
import { CONTACT_REQUEST_LIMITS } from '../../shared/wgContactRequests.js'

export function contactError(status, code, message, extra = {}) {
  return Object.assign(new Error(message), { status, code, ...extra })
}

function database() {
  const pool = getPool()
  if (!pool)
    throw contactError(
      503,
      'storage_unavailable',
      'Messages to contact points need the Hub database.',
    )
  return pool
}

const CONTACT_POINTS_SQL = `
  WITH duty AS (
    SELECT account_id, role FROM account_assignments
    WHERE scope_type='working_group' AND scope_id=$1 AND status='active'
      AND role IN ('contact','lead')
      AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())
    UNION
    SELECT p.account_id, p.role_in_wg AS role FROM wg_workspace_progress p
    WHERE p.wg_slug=$1 AND p.status='active' AND p.role_in_wg IN ('contact','lead')
      -- An ended appointment always wins over the group's own record.
      AND NOT EXISTS (
        SELECT 1 FROM account_assignments ended
        WHERE ended.account_id=p.account_id
          AND ended.scope_type='working_group' AND ended.scope_id=p.wg_slug
          AND ended.role=p.role_in_wg
          AND (ended.status<>'active' OR ended.ends_at <= now())
      )
  )
  SELECT a.id,
         COALESCE(NULLIF(p.display_name,''), a.name) AS display_name,
         p.pronouns,
         COALESCE(p.directory_visibility,'private') AS directory_visibility,
         ph.updated_at AS photo_updated_at,
         bool_or(duty.role='lead') AS is_lead
  FROM duty
  JOIN hub_accounts a ON a.id=duty.account_id
  LEFT JOIN member_profiles p ON p.account_id=a.id
  LEFT JOIN member_profile_photos ph ON ph.account_id=a.id
  WHERE a.entity_type='individual'
    AND a.member_status='verified'
    AND a.hub_access_status='active'
  GROUP BY a.id, p.display_name, a.name, p.pronouns, p.directory_visibility, ph.updated_at
  ORDER BY bool_or(duty.role='lead') DESC,
           lower(COALESCE(NULLIF(p.display_name,''), a.name)) ASC
  LIMIT 12`

/** Safe card fields for one Contact Point. */
export function contactPointView(row) {
  const shared = row.directory_visibility === 'members'
  const role = row.is_lead ? 'lead' : 'contact'
  return {
    id: row.id,
    displayName: row.display_name || 'Contact Point',
    role,
    roleLabel: wgDutyRoleLabel(role),
    pronouns: shared ? row.pronouns || '' : '',
    photoUrl: shared
      ? accountPhotoUrl(
          row.id,
          row.photo_updated_at instanceof Date
            ? row.photo_updated_at.toISOString()
            : row.photo_updated_at,
        )
      : null,
  }
}

export async function listWgContactPoints(slug) {
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(CONTACT_POINTS_SQL, [slug])
    return rows.map(contactPointView)
  }
  // Local fixture mode: the member directory already knows the duty roles.
  const result = await listMemberPeople({
    workingGroup: slug,
    workingGroupRole: 'manager',
    pageSize: 12,
  })
  return result.items.map((person) => {
    const role = person.contactRole === 'Lead' ? 'lead' : 'contact'
    return {
      id: person.id,
      displayName: person.displayName,
      role,
      roleLabel: wgDutyRoleLabel(role),
      pronouns: person.pronouns || '',
      photoUrl: person.photoUrl || null,
    }
  })
}

export async function isWgContactPoint(accountId, slug) {
  if (!accountId) return false
  const points = await listWgContactPoints(slug)
  return points.some((point) => point.id === accountId)
}

function iso(value) {
  return value instanceof Date ? value.toISOString() : value || null
}

function requestView(row, { forContactPoint = false } = {}) {
  return {
    id: row.id,
    workingGroup: { slug: row.wg_slug, name: groupName(row.wg_slug) },
    kind: row.kind,
    subject: row.subject,
    body: row.body,
    status: row.status,
    reply: row.reply_body
      ? {
          body: row.reply_body,
          byName: row.replier_name || 'Contact Point',
          at: iso(row.replied_at),
        }
      : null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    ...(forContactPoint
      ? { from: { id: row.requester_account_id, name: row.requester_name } }
      : {}),
  }
}

const SELECT_REQUEST = `
  SELECT r.*,
         COALESCE(NULLIF(rp.display_name,''), ra.name) AS requester_name,
         COALESCE(NULLIF(cp.display_name,''), ca.name) AS replier_name
  FROM wg_contact_requests r
  JOIN hub_accounts ra ON ra.id=r.requester_account_id
  LEFT JOIN member_profiles rp ON rp.account_id=r.requester_account_id
  LEFT JOIN hub_accounts ca ON ca.id=r.replied_by
  LEFT JOIN member_profiles cp ON cp.account_id=r.replied_by`

async function loadRequest(pool, id) {
  const { rows } = await pool.query(`${SELECT_REQUEST} WHERE r.id=$1`, [id])
  return rows[0] || null
}

/**
 * Store a member's message and notify the group's Contact Points in-app.
 * Returns { item, created, notified }.
 */
export async function createContactRequest({
  account,
  slug,
  input,
  now = new Date(),
}) {
  const pool = database()
  const recipients = (await listWgContactPoints(slug)).filter(
    (point) => point.id !== account.id,
  )
  if (!recipients.length)
    throw contactError(
      409,
      'no_contact_point',
      'This group has no Contact Point assigned yet, so there is nobody to receive the message.',
    )
  if (input.clientRequestId) {
    const { rows } = await pool.query(
      'SELECT id FROM wg_contact_requests WHERE requester_account_id=$1 AND client_request_id=$2',
      [account.id, input.clientRequestId],
    )
    if (rows[0]) {
      const existing = await loadRequest(pool, rows[0].id)
      return { item: requestView(existing), created: false, notified: 0 }
    }
  }
  const recent = await pool.query(
    `SELECT count(*)::int AS n, min(created_at) AS oldest FROM wg_contact_requests
     WHERE requester_account_id=$1 AND created_at > $2::timestamptz - interval '1 hour'`,
    [account.id, now.toISOString()],
  )
  if (recent.rows[0].n >= CONTACT_REQUEST_LIMITS.perHour) {
    const oldest = new Date(recent.rows[0].oldest).getTime()
    const retryAfter = Math.max(
      60,
      Math.ceil((oldest + 3_600_000 - now.getTime()) / 1000),
    )
    throw contactError(
      429,
      'rate_limited',
      `You have sent ${CONTACT_REQUEST_LIMITS.perHour} messages in the last hour. Please wait before sending another.`,
      { retryAfter },
    )
  }
  let row
  try {
    ;({
      rows: [row],
    } = await pool.query(
      `INSERT INTO wg_contact_requests
         (wg_slug, requester_account_id, kind, subject, body, client_request_id)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [
        slug,
        account.id,
        input.kind,
        input.subject,
        input.body,
        input.clientRequestId,
      ],
    ))
  } catch (error) {
    // Two identical submits raced past the lookup above.
    if (error.code === '23505' && input.clientRequestId) {
      const { rows } = await pool.query(
        'SELECT id FROM wg_contact_requests WHERE requester_account_id=$1 AND client_request_id=$2',
        [account.id, input.clientRequestId],
      )
      const existing = await loadRequest(pool, rows[0].id)
      return { item: requestView(existing), created: false, notified: 0 }
    }
    throw error
  }
  const stored = await loadRequest(pool, row.id)
  const name = groupName(slug) || slug
  const label = input.kind === 'request' ? 'request' : 'message'
  let notified = 0
  for (const point of recipients) {
    const result = await createInboxNotification({
      accountId: point.id,
      category: 'action_point',
      kind: 'wg_contact_request',
      title: `New ${label} for ${name} contact points`,
      body: `${stored.requester_name || 'A member'}: ${input.subject}`,
      scopeLabel: name,
      actionUrl: `/cp/${slug}#contact-requests`,
      actionLabel: 'Read and reply',
      sourceType: 'wg_contact_request',
      sourceId: stored.id,
      deduplicationKey: `wg_contact_request:${stored.id}:${point.id}`,
      actorId: account.id,
    })
    if (result.created) notified += 1
  }
  return { item: requestView(stored), created: true, notified }
}

export async function listOwnContactRequests({ account, slug }) {
  const pool = database()
  const { rows } = await pool.query(
    `${SELECT_REQUEST}
     WHERE r.requester_account_id=$1 AND r.wg_slug=$2
     ORDER BY r.created_at DESC LIMIT 20`,
    [account.id, slug],
  )
  return rows.map((row) => requestView(row))
}

export async function listGroupContactRequests({ slug }) {
  const pool = database()
  const { rows } = await pool.query(
    `${SELECT_REQUEST}
     WHERE r.wg_slug=$1
     ORDER BY (r.status='open') DESC, r.created_at DESC LIMIT 50`,
    [slug],
  )
  return rows.map((row) => requestView(row, { forContactPoint: true }))
}

/** A Contact Point answers or closes a request; the requester is told in-app. */
export async function replyToContactRequest({ account, slug, id, input }) {
  const pool = database()
  const existing = await loadRequest(pool, id)
  if (!existing || existing.wg_slug !== slug)
    throw contactError(404, 'not_found', 'Message not found.')
  if (existing.reply_body && input.body)
    throw contactError(
      409,
      'already_replied',
      'This message already has its one reply.',
    )
  const {
    rows: [updated],
  } = await pool.query(
    `UPDATE wg_contact_requests
     SET status=$2,
         reply_body=COALESCE($3, reply_body),
         replied_by=CASE WHEN $3::text IS NULL THEN replied_by ELSE $4::uuid END,
         replied_at=CASE WHEN $3::text IS NULL THEN replied_at ELSE now() END,
         updated_at=now()
     WHERE id=$1 RETURNING updated_at`,
    [id, input.status, input.body, account.id],
  )
  const stored = await loadRequest(pool, id)
  const name = groupName(slug) || slug
  const notice = await createInboxNotification({
    accountId: stored.requester_account_id,
    category: 'action_point',
    kind: 'wg_contact_reply',
    title: input.body
      ? `Reply from ${name} contact points`
      : `${name} contact points closed your message`,
    body: stored.subject,
    scopeLabel: name,
    actionUrl: `/groups/${slug}#wg-contact`,
    actionLabel: 'Open the reply',
    sourceType: 'wg_contact_request',
    sourceId: stored.id,
    deduplicationKey: `wg_contact_reply:${stored.id}:${new Date(updated.updated_at).getTime()}`,
    actorId: account.id,
  })
  return {
    item: requestView(stored, { forContactPoint: true }),
    before: { status: existing.status },
    notified: notice.created ? 1 : 0,
  }
}
