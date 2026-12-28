import { createHash, randomBytes } from 'node:crypto'
import { getPool } from './db.js'
import { recordAudit } from './audit.js'
import { findAccountByEmail } from './accounts.js'
import {
  canAdminister,
  canConfirmClaim,
  canFileMeeting,
  canRecordOutcome,
  canUpdateAction,
  cleanText,
  httpUrl,
  isUuid,
  existingLiaisonSlug,
  knownOperationalTeam,
  nextSelectionStatus,
  slugify,
  toPublicPortal,
  validateDecision,
  validateRoleInput,
  validateSelectionInput,
} from '../../shared/representation.js'
import {
  notifyClaimDecision,
  notifyClaimSubmitted,
  notifyMeetingFiled,
  notifySelectionOpened,
} from './notifications/triggers.js'

// A liaison who picks "Other" sends only the team name. If an existing liaison
// team already uses that name (any letter case), reuse its slug so the team
// keeps one key. Known operational teams always use their own slug.
async function reuseExistingLiaisonSlug(pool, input, value) {
  if (!value || value.kind !== 'liaison') return value
  if (String(input?.bodySlug || '').trim()) return value
  if (knownOperationalTeam(value.bodyLabel)) return value
  const { rows } = await pool.query(
    `SELECT body_slug, body_label FROM constituency_role_claims
      WHERE kind = 'liaison'
      ORDER BY created_at ASC`,
  )
  const existing = existingLiaisonSlug(value.bodyLabel, rows)
  return existing ? { ...value, bodySlug: existing } : value
}

function fail(status, code, message, fields) {
  const error = new Error(message)
  error.status = status
  error.code = code
  if (fields) error.fields = fields
  return error
}

function requireDb() {
  const pool = getPool()
  if (!pool)
    throw fail(503, 'unavailable', 'The constituency database is unavailable.')
  return pool
}

function emailKey(email) {
  return String(email || '')
    .trim()
    .toLowerCase()
}

function mapClaim(row) {
  if (!row) return null
  return {
    id: row.id,
    accountId: row.account_id,
    holderName: row.holder_name || '',
    kind: row.kind,
    title: row.title,
    bodySlug: row.body_slug,
    bodyLabel: row.body_label,
    origin: row.origin,
    originNote: row.origin_note || '',
    evidenceUrl: row.evidence_url || '',
    status: row.status,
    returnNote: row.return_note || '',
    selectionRoundId: row.selection_round_id,
    roundSlug: row.round_slug || '',
    confirmedAt: row.confirmed_at,
    endedAt: row.ended_at,
    endReason: row.end_reason || '',
    createdAt: row.created_at,
  }
}

const CLAIM_SELECT = `
  SELECT c.*, a.name AS holder_name, r.slug AS round_slug
    FROM constituency_role_claims c
    JOIN hub_accounts a ON a.id = c.account_id
    LEFT JOIN selection_rounds r ON r.id = c.selection_round_id
`

async function confirmedRoles(accountId) {
  const pool = requireDb()
  const { rows } = await pool.query(
    `${CLAIM_SELECT} WHERE c.account_id = $1 AND c.status = 'confirmed'`,
    [accountId],
  )
  return rows.map(mapClaim)
}

export async function accessFor(account) {
  const roles = await confirmedRoles(account.id)
  const admin = canAdminister(account, roles)
  return {
    canAdminister: admin,
    canConfirm: admin,
    bodies: roles.map((role) => ({
      kind: role.kind,
      title: role.title,
      bodySlug: role.bodySlug,
      bodyLabel: role.bodyLabel,
    })),
  }
}

export async function listMyClaims(accountId) {
  const pool = requireDb()
  const { rows } = await pool.query(
    `${CLAIM_SELECT} WHERE c.account_id = $1 ORDER BY c.created_at DESC`,
    [accountId],
  )
  return rows.map(mapClaim)
}

export async function listClaimQueue(account) {
  const roles = await confirmedRoles(account.id)
  if (!canAdminister(account, roles)) return []
  const pool = requireDb()
  const { rows } = await pool.query(`${CLAIM_SELECT} ORDER BY c.created_at ASC`)
  return rows.map(mapClaim)
}

export async function createClaim(account, input) {
  const parsed = validateRoleInput(input)
  if (!parsed.ok)
    throw fail(
      400,
      'validation',
      'Check the role and try again.',
      parsed.fields,
    )
  const pool = requireDb()
  parsed.value = await reuseExistingLiaisonSlug(pool, input, parsed.value)
  // A second identical request from the same person is not a new request.
  const open = await pool.query(
    `SELECT id FROM constituency_role_claims
      WHERE account_id = $1 AND kind = $2 AND body_slug = $3
        AND lower(btrim(title)) = lower(btrim($4))
        AND status IN ('claimed', 'returned')
      ORDER BY created_at ASC LIMIT 1`,
    [account.id, parsed.value.kind, parsed.value.bodySlug, parsed.value.title],
  )
  if (open.rows[0]) {
    const existing = (await listMyClaims(account.id)).find(
      (item) => item.id === open.rows[0].id,
    )
    if (existing) return existing
  }
  const { rows } = await pool.query(
    `INSERT INTO constituency_role_claims
       (account_id, kind, title, body_slug, body_label, origin, origin_note, evidence_url, selection_round_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id`,
    [
      account.id,
      parsed.value.kind,
      parsed.value.title,
      parsed.value.bodySlug,
      parsed.value.bodyLabel,
      parsed.value.origin,
      parsed.value.originNote,
      parsed.value.evidenceUrl,
      isUuid(input.selectionRoundId) ? input.selectionRoundId : null,
    ],
  )
  await recordAudit({
    actorId: account.id,
    action: 'representation.role_claimed',
    targetType: 'constituency_role_claim',
    targetId: rows[0].id,
    after: { kind: parsed.value.kind, bodySlug: parsed.value.bodySlug },
  })
  const claim = (await listMyClaims(account.id)).find(
    (item) => item.id === rows[0].id,
  )
  await notifyClaimSubmitted(claim, account.id)
  return claim
}

async function loadClaim(id) {
  const pool = requireDb()
  const { rows } = await pool.query(`${CLAIM_SELECT} WHERE c.id = $1`, [id])
  return mapClaim(rows[0])
}

export async function confirmClaim(actor, claimId) {
  const claim = await loadClaim(claimId)
  if (!claim) throw fail(404, 'not_found', 'That role claim was not found.')
  const roles = await confirmedRoles(actor.id)
  if (!canConfirmClaim(actor, claim, roles)) {
    throw fail(
      403,
      'forbidden',
      'Someone else with GCT, Focal Point, or admin access confirms this claim.',
    )
  }
  const pool = requireDb()
  await pool.query(
    `UPDATE constituency_role_claims
        SET status = 'confirmed', confirmed_by = $2, confirmed_at = now(), updated_at = now()
      WHERE id = $1 AND status IN ('claimed', 'returned')`,
    [claimId, actor.id],
  )
  await recordAudit({
    actorId: actor.id,
    action: 'representation.role_confirmed',
    targetType: 'constituency_role_claim',
    targetId: claimId,
    before: { status: claim.status },
    after: { status: 'confirmed' },
  })
  const confirmed = await loadClaim(claimId)
  await notifyClaimDecision(confirmed, 'confirmed', actor.id)
  return confirmed
}

export async function returnClaim(actor, claimId, note) {
  const claim = await loadClaim(claimId)
  if (!claim) throw fail(404, 'not_found', 'That role claim was not found.')
  const roles = await confirmedRoles(actor.id)
  if (
    !canAdminister(actor, roles) ||
    String(actor.id) === String(claim.accountId)
  ) {
    throw fail(403, 'forbidden', 'A different GCT member returns this claim.')
  }
  const text = cleanText(note, 500)
  if (text.length < 3)
    throw fail(400, 'validation', 'Write a note explaining what to change.')
  const pool = requireDb()
  await pool.query(
    `UPDATE constituency_role_claims
        SET status = 'returned', return_note = $2, updated_at = now()
      WHERE id = $1`,
    [claimId, text],
  )
  await recordAudit({
    actorId: actor.id,
    action: 'representation.role_returned',
    targetType: 'constituency_role_claim',
    targetId: claimId,
    after: { status: 'returned' },
  })
  const returned = await loadClaim(claimId)
  await notifyClaimDecision(returned, 'returned', actor.id)
  return returned
}

export async function denyClaim(actor, claimId, note) {
  const claim = await loadClaim(claimId)
  if (!claim) throw fail(404, 'not_found', 'That role claim was not found.')
  const roles = await confirmedRoles(actor.id)
  if (
    !canAdminister(actor, roles) ||
    String(actor.id) === String(claim.accountId)
  ) {
    throw fail(403, 'forbidden', 'A different GCT member denies this claim.')
  }
  if (!['claimed', 'returned'].includes(claim.status)) {
    throw fail(
      409,
      'conflict',
      'Only a request that is waiting or sent back can be denied.',
    )
  }
  const text = cleanText(note, 500)
  const pool = requireDb()
  await pool.query(
    `UPDATE constituency_role_claims
        SET status = 'denied', return_note = $2, updated_at = now()
      WHERE id = $1 AND status IN ('claimed', 'returned')`,
    [claimId, text],
  )
  await recordAudit({
    actorId: actor.id,
    action: 'representation.role_denied',
    targetType: 'constituency_role_claim',
    targetId: claimId,
    before: { status: claim.status },
    after: { status: 'denied' },
  })
  const denied = await loadClaim(claimId)
  await notifyClaimDecision(denied, 'denied', actor.id)
  return denied
}

export async function endClaim(actor, claimId, reason) {
  const claim = await loadClaim(claimId)
  if (!claim) throw fail(404, 'not_found', 'That role claim was not found.')
  const roles = await confirmedRoles(actor.id)
  const self = String(actor.id) === String(claim.accountId)
  if (!self && !canAdminister(actor, roles)) {
    throw fail(
      403,
      'forbidden',
      'The holder or a GCT member can end this role.',
    )
  }
  const text = cleanText(reason, 300)
  if (text.length < 3)
    throw fail(400, 'validation', 'Write why the role is ending.')
  const pool = requireDb()
  await pool.query(
    `UPDATE constituency_role_claims
        SET status = 'ended', ended_at = now(), end_reason = $2, updated_at = now()
      WHERE id = $1`,
    [claimId, text],
  )
  await recordAudit({
    actorId: actor.id,
    action: 'representation.role_ended',
    targetType: 'constituency_role_claim',
    targetId: claimId,
    after: { status: 'ended' },
  })
  return loadClaim(claimId)
}

function mapMeeting(row, actions = []) {
  return {
    id: row.id,
    bodySlug: row.body_slug,
    bodyLabel: row.body_label,
    title: row.title,
    heldAt: row.held_at,
    minutesUrl: row.minutes_url || '',
    extract: row.extract || '',
    visibility: row.visibility,
    status: row.status,
    createdAt: row.created_at,
    actions,
  }
}

function mapAction(row) {
  return {
    id: row.id,
    meetingId: row.meeting_id,
    title: row.title,
    detail: row.detail || '',
    ownerAccountId: row.owner_account_id,
    ownerName: row.owner_name || '',
    dueOn: row.due_on,
    status: row.status,
    dropReason: row.drop_reason || '',
    bodySlug: row.body_slug,
    bodyLabel: row.body_label,
    meetingTitle: row.meeting_title,
    meetingVisibility: row.visibility,
    meetingStatus: row.meeting_status,
  }
}

export async function listMeetings(account) {
  const pool = requireDb()
  const roles = await confirmedRoles(account.id)
  const admin = canAdminister(account, roles)
  const slugs = roles.map((role) => role.bodySlug)
  const { rows } = await pool.query(
    `SELECT * FROM meetings
      WHERE status = 'filed'
         OR created_by = $1
         OR $2::boolean
         OR body_slug = ANY($3::text[])
      ORDER BY created_at DESC
      LIMIT 100`,
    [account.id, admin, slugs],
  )
  if (!rows.length) return []
  const ids = rows.map((row) => row.id)
  const actions = await pool.query(
    `SELECT a.*, m.body_slug, m.body_label, m.title AS meeting_title,
            m.visibility, m.status AS meeting_status, o.name AS owner_name
       FROM meeting_actions a
       JOIN meetings m ON m.id = a.meeting_id
       LEFT JOIN hub_accounts o ON o.id = a.owner_account_id
      WHERE a.meeting_id = ANY($1::uuid[])
      ORDER BY a.due_on NULLS LAST, a.title`,
    [ids],
  )
  const grouped = new Map()
  for (const action of actions.rows) {
    const list = grouped.get(action.meeting_id) || []
    list.push(mapAction(action))
    grouped.set(action.meeting_id, list)
  }
  return rows.map((row) => mapMeeting(row, grouped.get(row.id) || []))
}

function actionInputs(actions, accountId) {
  const list = Array.isArray(actions) ? actions.slice(0, 30) : []
  return list.map((action) => {
    const title = cleanText(action.title, 160)
    if (title.length < 3) {
      throw fail(400, 'validation', 'Each action needs a short title.')
    }
    const owner = action.ownerAccountId || null
    if (owner && !isUuid(owner)) {
      throw fail(400, 'validation', 'An action owner must be a Hub account.')
    }
    return {
      title,
      detail: cleanText(action.detail, 800),
      ownerAccountId: owner,
      dueOn: action.dueOn || null,
      createdBy: accountId,
    }
  })
}

export async function createMeeting(account, input, { draft = false } = {}) {
  const roles = await confirmedRoles(account.id)
  const bodySlug = String(input.bodySlug || '')
    .trim()
    .toLowerCase()
  const bodyLabel = cleanText(input.bodyLabel, 80)
  const title = cleanText(input.title, 160)
  if (title.length < 3) throw fail(400, 'validation', 'Name the meeting.')
  if (bodySlug.length < 2 || bodyLabel.length < 2) {
    throw fail(400, 'validation', 'Name the body the meeting belongs to.')
  }
  const fileNow = !draft && canFileMeeting(account, roles, bodySlug)
  if (!draft && !fileNow) {
    throw fail(
      403,
      'forbidden',
      'A confirmed role on this body files the meeting. Save a draft instead.',
    )
  }
  let minutesUrl = ''
  if (input.minutesUrl) {
    minutesUrl = httpUrl(input.minutesUrl)
    if (minutesUrl == null)
      throw fail(400, 'validation', 'Use an http(s) minutes link.')
  }
  const visibility = input.visibility === 'public' ? 'public' : 'body'
  const actions = actionInputs(input.actions, account.id)
  const pool = requireDb()
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const inserted = await client.query(
      `INSERT INTO meetings
         (body_slug, body_label, title, held_at, minutes_url, extract, visibility, status, filed_by, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id`,
      [
        bodySlug,
        bodyLabel,
        title,
        input.heldAt || null,
        minutesUrl,
        cleanText(input.extract, 2000),
        visibility,
        fileNow ? 'filed' : 'draft',
        fileNow ? account.id : null,
        account.id,
      ],
    )
    const meetingId = inserted.rows[0].id
    for (const action of actions) {
      await client.query(
        `INSERT INTO meeting_actions
           (meeting_id, title, detail, owner_account_id, due_on, created_by)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          meetingId,
          action.title,
          action.detail,
          action.ownerAccountId,
          action.dueOn,
          action.createdBy,
        ],
      )
    }
    await recordAudit({
      actorId: account.id,
      action: fileNow
        ? 'representation.meeting_filed'
        : 'representation.meeting_drafted',
      targetType: 'meeting',
      targetId: meetingId,
      after: {
        bodySlug,
        status: fileNow ? 'filed' : 'draft',
        actions: actions.length,
      },
      client,
    })
    await client.query('COMMIT')
    if (fileNow) await notifyMeetingFiled(meetingId, account.id)
    return meetingId
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function fileMeeting(account, meetingId) {
  const pool = requireDb()
  const { rows } = await pool.query('SELECT * FROM meetings WHERE id = $1', [
    meetingId,
  ])
  const meeting = rows[0]
  if (!meeting) throw fail(404, 'not_found', 'That meeting was not found.')
  const roles = await confirmedRoles(account.id)
  if (!canFileMeeting(account, roles, meeting.body_slug)) {
    throw fail(
      403,
      'forbidden',
      'A confirmed role on this body files the meeting.',
    )
  }
  await pool.query(
    `UPDATE meetings
        SET status = 'filed', filed_by = $2, updated_at = now()
      WHERE id = $1`,
    [meetingId, account.id],
  )
  await recordAudit({
    actorId: account.id,
    action: 'representation.meeting_filed',
    targetType: 'meeting',
    targetId: meetingId,
    before: { status: meeting.status },
    after: { status: 'filed' },
  })
  await notifyMeetingFiled(meetingId, account.id)
  return { id: meetingId, status: 'filed' }
}

export async function updateAction(account, actionId, input) {
  const pool = requireDb()
  const { rows } = await pool.query(
    `SELECT a.*, m.body_slug, m.body_label, m.title AS meeting_title,
            m.visibility, m.status AS meeting_status
       FROM meeting_actions a
       JOIN meetings m ON m.id = a.meeting_id
      WHERE a.id = $1`,
    [actionId],
  )
  const action = rows[0] ? mapAction(rows[0]) : null
  if (!action) throw fail(404, 'not_found', 'That action was not found.')
  if (action.meetingStatus !== 'filed') {
    throw fail(409, 'conflict', 'File the meeting before updating its actions.')
  }
  const roles = await confirmedRoles(account.id)
  if (!canUpdateAction(account, roles, action)) {
    throw fail(
      403,
      'forbidden',
      'The owner or a confirmed role on this body updates the action.',
    )
  }
  const status = String(input.status || '')
  if (!['open', 'in_progress', 'done', 'dropped'].includes(status)) {
    throw fail(400, 'validation', 'Choose a status.')
  }
  const dropReason = cleanText(input.dropReason, 300)
  if (status === 'dropped' && dropReason.length < 3) {
    throw fail(400, 'validation', 'Say why the action was dropped.')
  }
  await pool.query(
    `UPDATE meeting_actions
        SET status = $2, drop_reason = $3, updated_at = now()
      WHERE id = $1`,
    [actionId, status, status === 'dropped' ? dropReason : ''],
  )
  await recordAudit({
    actorId: account.id,
    action: 'representation.action_updated',
    targetType: 'meeting_action',
    targetId: actionId,
    before: { status: action.status },
    after: { status },
  })
  return { id: actionId, status }
}

function mapRound(row, extras = {}) {
  return {
    id: row.id,
    slug: row.slug,
    roleKind: row.role_kind,
    roleTitle: row.role_title,
    bodySlug: row.body_slug,
    bodyLabel: row.body_label,
    status: row.status,
    eligibility: row.eligibility,
    applyUrl: row.apply_url || '',
    opensOn: row.opens_on,
    closesOn: row.closes_on,
    published: row.published,
    applicantCount: row.applicant_count,
    rationale: row.rationale || '',
    conflictNote: row.conflict_note || '',
    withdrawReason: row.withdraw_reason || '',
    report: row.report || '',
    recorderName: row.recorder_name || '',
    recordedBy: row.recorded_by,
    createdAt: row.created_at,
    ...extras,
  }
}

async function portalParts() {
  const pool = getPool()
  if (!pool) return { standingNote: '', roles: [], rounds: [], actions: [] }
  const note = await pool.query(
    'SELECT body FROM representation_notes WHERE id = 1',
  )
  const roles = await pool.query(
    `${CLAIM_SELECT} WHERE c.status = 'confirmed' ORDER BY c.body_label, c.title`,
  )
  const rounds = await pool.query(
    `SELECT r.*, a.name AS recorder_name
       FROM selection_rounds r
       LEFT JOIN hub_accounts a ON a.id = r.recorded_by
      WHERE r.published = true
      ORDER BY r.updated_at DESC`,
  )
  const appointed = await pool.query(
    `SELECT c.selection_round_id, c.title, a.name AS holder_name
       FROM constituency_role_claims c
       JOIN hub_accounts a ON a.id = c.account_id
      WHERE c.status = 'confirmed' AND c.selection_round_id IS NOT NULL`,
  )
  const byRound = new Map()
  for (const row of appointed.rows) {
    const list = byRound.get(row.selection_round_id) || []
    list.push({ title: row.title, holderName: row.holder_name })
    byRound.set(row.selection_round_id, list)
  }
  const actions = await pool.query(
    `SELECT a.id, a.title, a.status, a.due_on, o.name AS owner_name,
            m.title AS meeting_title, m.body_label, m.visibility
       FROM meeting_actions a
       JOIN meetings m ON m.id = a.meeting_id
       LEFT JOIN hub_accounts o ON o.id = a.owner_account_id
      WHERE m.visibility = 'public' AND m.status = 'filed'
      ORDER BY a.due_on NULLS LAST
      LIMIT 100`,
  )
  return {
    standingNote: note.rows[0]?.body || '',
    roles: roles.rows.map(mapClaim),
    rounds: rounds.rows.map((row) =>
      mapRound(row, { appointed: byRound.get(row.id) || [] }),
    ),
    actions: actions.rows.map((row) => ({
      id: row.id,
      title: row.title,
      status: row.status,
      dueOn: row.due_on,
      ownerName: row.owner_name || '',
      meetingTitle: row.meeting_title,
      bodyLabel: row.body_label,
      meetingVisibility: row.visibility,
    })),
  }
}

export async function publicPortal() {
  return toPublicPortal(await portalParts())
}

export async function publicRound(slug) {
  const portal = await publicPortal()
  return portal.rounds.find((round) => round.slug === slug) || null
}

export async function listSelectionDesk(account) {
  const roles = await confirmedRoles(account.id)
  const admin = canAdminister(account, roles)
  const pool = requireDb()
  const { rows } = await pool.query(
    `SELECT r.*, a.name AS recorder_name
       FROM selection_rounds r
       LEFT JOIN hub_accounts a ON a.id = r.recorded_by
      ORDER BY r.created_at DESC
      LIMIT 100`,
  )
  const visible = admin ? rows : rows.filter((row) => row.published)
  let applicants = []
  if (admin && visible.length) {
    const found = await pool.query(
      `SELECT round_id, account_id, display_name, status
         FROM selection_applicants
        WHERE round_id = ANY($1::uuid[])
        ORDER BY display_name`,
      [visible.map((row) => row.id)],
    )
    applicants = found.rows
  }
  const mine = await pool.query(
    `SELECT round_id, status FROM selection_applicants WHERE account_id = $1`,
    [account.id],
  )
  return visible.map((row) =>
    mapRound(row, {
      applicants: admin
        ? applicants
            .filter((item) => item.round_id === row.id)
            .map((item) => ({
              accountId: item.account_id,
              displayName: item.display_name,
              status: item.status,
            }))
        : [],
      myApplication:
        mine.rows.find((item) => item.round_id === row.id)?.status || '',
    }),
  )
}

export async function createSelection(
  account,
  input,
  { published = false } = {},
) {
  const roles = await confirmedRoles(account.id)
  if (published && !canAdminister(account, roles)) {
    throw fail(403, 'forbidden', 'A GCT member publishes a selection round.')
  }
  const parsed = validateSelectionInput(input)
  if (!parsed.ok) {
    throw fail(
      400,
      'validation',
      'Check the selection and try again.',
      parsed.fields,
    )
  }
  const pool = requireDb()
  let slug = slugify(parsed.value.roleTitle)
  const existing = await pool.query(
    'SELECT 1 FROM selection_rounds WHERE slug = $1',
    [slug],
  )
  if (existing.rowCount)
    slug = `${slug}-${randomBytes(2).toString('hex')}`.slice(0, 80)
  const { rows } = await pool.query(
    `INSERT INTO selection_rounds
       (slug, role_kind, role_title, body_slug, body_label, status, eligibility, apply_url,
        opens_on, closes_on, published, created_by)
     VALUES ($1,$2,$3,$4,$5,'announced',$6,$7,$8,$9,$10,$11)
     RETURNING id, slug`,
    [
      slug,
      parsed.value.roleKind,
      parsed.value.roleTitle,
      parsed.value.bodySlug,
      parsed.value.bodyLabel,
      parsed.value.eligibility,
      parsed.value.applyUrl,
      parsed.value.opensOn,
      parsed.value.closesOn,
      Boolean(published) && canAdminister(account, roles),
      account.id,
    ],
  )
  await recordAudit({
    actorId: account.id,
    action: 'representation.selection_drafted',
    targetType: 'selection_round',
    targetId: rows[0].id,
    after: { slug: rows[0].slug, published: Boolean(published) },
  })
  return { id: rows[0].id, slug: rows[0].slug }
}

export async function setSelectionStatus(
  account,
  roundId,
  status,
  withdrawReason,
) {
  const roles = await confirmedRoles(account.id)
  if (!canAdminister(account, roles)) {
    throw fail(403, 'forbidden', 'A GCT member moves a selection round.')
  }
  const pool = requireDb()
  const { rows } = await pool.query(
    'SELECT * FROM selection_rounds WHERE id = $1',
    [roundId],
  )
  const round = rows[0]
  if (!round) throw fail(404, 'not_found', 'That selection was not found.')
  if (status === 'decided') {
    throw fail(400, 'validation', 'Record the outcome to decide a round.')
  }
  if (!nextSelectionStatus(round.status, status)) {
    throw fail(
      409,
      'conflict',
      'That status change is not available from here.',
    )
  }
  const reason = cleanText(withdrawReason, 300)
  if (status === 'withdrawn' && reason.length < 3) {
    throw fail(400, 'validation', 'Say why the round was withdrawn.')
  }
  await pool.query(
    `UPDATE selection_rounds
        SET status = $2,
            published = true,
            withdraw_reason = CASE WHEN $2 = 'withdrawn' THEN $3 ELSE withdraw_reason END,
            updated_at = now()
      WHERE id = $1`,
    [roundId, status, reason],
  )
  await recordAudit({
    actorId: account.id,
    action: 'representation.selection_status',
    targetType: 'selection_round',
    targetId: roundId,
    before: { status: round.status },
    after: { status },
  })
  if (status === 'open') await notifySelectionOpened(round, account.id)
  return { id: roundId, status }
}

export async function applyToSelection(account, roundId) {
  const pool = requireDb()
  const { rows } = await pool.query(
    'SELECT * FROM selection_rounds WHERE id = $1',
    [roundId],
  )
  const round = rows[0]
  if (!round || !round.published || round.status !== 'open') {
    throw fail(
      409,
      'conflict',
      'Applications are open only on a published open round.',
    )
  }
  await pool.query(
    `INSERT INTO selection_applicants (round_id, account_id, display_name)
     VALUES ($1,$2,$3)
     ON CONFLICT (round_id, account_id) DO NOTHING`,
    [roundId, account.id, account.name || 'Member'],
  )
  await recordAudit({
    actorId: account.id,
    action: 'representation.selection_applied',
    targetType: 'selection_round',
    targetId: roundId,
  })
  return { roundId, status: 'applied' }
}

export async function decideSelection(account, roundId, input) {
  const parsed = validateDecision(input)
  if (!parsed.ok) {
    throw fail(
      400,
      'validation',
      'The outcome needs a count, a rationale, and a report.',
      parsed.fields,
    )
  }
  const roles = await confirmedRoles(account.id)
  if (!canAdminister(account, roles)) {
    throw fail(403, 'forbidden', 'A GCT member records the outcome.')
  }
  const pool = requireDb()
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const current = await client.query(
      'SELECT * FROM selection_rounds WHERE id = $1 FOR UPDATE',
      [roundId],
    )
    const round = current.rows[0]
    if (!round) throw fail(404, 'not_found', 'That selection was not found.')
    if (round.status !== 'closed') {
      throw fail(
        409,
        'conflict',
        'Close the round before recording the outcome.',
      )
    }
    const applicants = await client.query(
      'SELECT account_id FROM selection_applicants WHERE round_id = $1',
      [roundId],
    )
    const applicantIds = applicants.rows.map((row) => row.account_id)
    if (parsed.value.declaredCount < applicantIds.length) {
      throw fail(
        400,
        'validation',
        'The applicant count cannot be smaller than the applications on the Hub.',
      )
    }
    const appointed = []
    for (const email of parsed.value.appointedEmails) {
      const holder = await findAccountByEmail(email)
      if (!holder) {
        throw fail(
          400,
          'validation',
          'Each appointed person needs a Hub account.',
          {
            appointedEmails:
              'One or more appointed emails do not have a Hub account.',
          },
        )
      }
      appointed.push(holder)
    }
    const appointedIds = appointed.map((holder) => holder.id)
    if (!canRecordOutcome(account.id, applicantIds, appointedIds)) {
      throw fail(
        403,
        'forbidden',
        'An applicant in this round cannot record its outcome.',
      )
    }
    for (const holder of appointed) {
      const existing = await client.query(
        `SELECT id FROM constituency_role_claims
          WHERE account_id = $1 AND selection_round_id = $2
          LIMIT 1`,
        [holder.id, roundId],
      )
      if (existing.rows[0]) {
        await client.query(
          `UPDATE constituency_role_claims
              SET status = 'confirmed', confirmed_by = $2, confirmed_at = now(), updated_at = now(),
                  title = $3, kind = $4, body_slug = $5, body_label = $6
            WHERE id = $1`,
          [
            existing.rows[0].id,
            account.id,
            round.role_title,
            round.role_kind,
            round.body_slug,
            round.body_label,
          ],
        )
      } else {
        await client.query(
          `INSERT INTO constituency_role_claims
             (account_id, kind, title, body_slug, body_label, origin, selection_round_id,
              status, confirmed_by, confirmed_at)
           VALUES ($1,$2,$3,$4,$5,'selection',$6,'confirmed',$7,now())`,
          [
            holder.id,
            round.role_kind,
            round.role_title,
            round.body_slug,
            round.body_label,
            roundId,
            account.id,
          ],
        )
      }
    }
    if (applicantIds.length) {
      await client.query(
        `UPDATE selection_applicants
            SET status = CASE WHEN account_id = ANY($2::uuid[]) THEN 'appointed' ELSE 'not_selected' END
          WHERE round_id = $1`,
        [roundId, appointedIds],
      )
    }
    await client.query(
      `UPDATE selection_rounds
          SET status = 'decided',
              published = true,
              applicant_count = $2,
              rationale = $3,
              report = $4,
              conflict_note = $5,
              recorded_by = $6,
              recorded_at = now(),
              updated_at = now()
        WHERE id = $1`,
      [
        roundId,
        parsed.value.declaredCount,
        parsed.value.rationale,
        parsed.value.report,
        parsed.value.conflictNote,
        account.id,
      ],
    )
    await recordAudit({
      actorId: account.id,
      action: 'representation.selection_decided',
      targetType: 'selection_round',
      targetId: roundId,
      after: {
        applicantCount: parsed.value.declaredCount,
        appointedIds,
      },
      client,
    })
    await client.query('COMMIT')
    return { id: roundId, status: 'decided' }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function updateStandingNote(account, body) {
  const roles = await confirmedRoles(account.id)
  if (!canAdminister(account, roles)) {
    throw fail(
      403,
      'forbidden',
      'A GCT member updates the representation note.',
    )
  }
  const text = String(body || '')
    .trim()
    .slice(0, 2000)
  const pool = requireDb()
  await pool.query(
    `INSERT INTO representation_notes (id, body, updated_by, updated_at)
     VALUES (1, $1, $2, now())
     ON CONFLICT (id) DO UPDATE
       SET body = EXCLUDED.body, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [text, account.id],
  )
  await recordAudit({
    actorId: account.id,
    action: 'representation.note_updated',
    targetType: 'representation_note',
    targetId: '1',
  })
  return { body: text }
}

export async function createRoleInvite(account, input) {
  const roles = await confirmedRoles(account.id)
  if (!canAdminister(account, roles)) {
    throw fail(403, 'forbidden', 'A GCT member creates a role invite.')
  }
  const parsed = validateRoleInput(input)
  if (!parsed.ok)
    throw fail(
      400,
      'validation',
      'Check the role and try again.',
      parsed.fields,
    )
  const email = emailKey(input.email)
  if (!email.includes('@'))
    throw fail(400, 'validation', 'The invite needs the holder email.')
  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const pool = requireDb()
  parsed.value = await reuseExistingLiaisonSlug(pool, input, parsed.value)
  await pool.query(
    `INSERT INTO role_invites
       (token_hash, email_key, kind, title, body_slug, body_label, origin, selection_round_id, expires_at, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now() + interval '14 days', $9)`,
    [
      tokenHash,
      email,
      parsed.value.kind,
      parsed.value.title,
      parsed.value.bodySlug,
      parsed.value.bodyLabel,
      parsed.value.origin,
      isUuid(input.selectionRoundId) ? input.selectionRoundId : null,
      account.id,
    ],
  )
  return {
    token,
    url: `/role?invite=${token}`,
    expiresInDays: 14,
  }
}

export async function previewRoleInvite(token) {
  const pool = getPool()
  if (!pool) return null
  const tokenHash = createHash('sha256')
    .update(String(token || ''))
    .digest('hex')
  const { rows } = await pool.query(
    `SELECT kind, title, body_label, expires_at, used_at
       FROM role_invites WHERE token_hash = $1`,
    [tokenHash],
  )
  const row = rows[0]
  if (!row || row.used_at || new Date(row.expires_at) <= new Date()) return null
  return {
    kind: row.kind,
    title: row.title,
    bodyLabel: row.body_label,
    expiresAt: row.expires_at,
  }
}

export async function acceptRoleInvite(account, token) {
  const pool = requireDb()
  const tokenHash = createHash('sha256')
    .update(String(token || ''))
    .digest('hex')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const found = await client.query(
      'SELECT * FROM role_invites WHERE token_hash = $1 FOR UPDATE',
      [tokenHash],
    )
    const invite = found.rows[0]
    if (
      !invite ||
      invite.used_at ||
      new Date(invite.expires_at) <= new Date()
    ) {
      throw fail(404, 'not_found', 'This invite is no longer available.')
    }
    if (emailKey(account.email) !== invite.email_key) {
      throw fail(
        403,
        'forbidden',
        'Sign in with the email address this invite was made for.',
      )
    }
    const inserted = await client.query(
      `INSERT INTO constituency_role_claims
         (account_id, kind, title, body_slug, body_label, origin, selection_round_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id`,
      [
        account.id,
        invite.kind,
        invite.title,
        invite.body_slug,
        invite.body_label,
        invite.origin,
        invite.selection_round_id,
      ],
    )
    await client.query(
      'UPDATE role_invites SET used_by = $2, used_at = now() WHERE id = $1',
      [invite.id, account.id],
    )
    await client.query('COMMIT')
    return { claimId: inserted.rows[0].id, status: 'claimed' }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function proposeRoleClaim(account, input) {
  return createClaim(account, input)
}

export async function proposeMeeting(account, input) {
  const id = await createMeeting(account, input, { draft: true })
  return { id, status: 'draft' }
}

export async function proposeSelection(account, input) {
  return createSelection(account, input, { published: false })
}
