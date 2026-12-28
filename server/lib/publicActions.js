// Contact-point pilot: public actions shown under "This week".
import { getPool } from './db.js'
import { UNFCCC_FILINGS } from '../../shared/unfcccFilings.js'
import { groupName } from './store.js'
import {
  DEFAULT_PILOT_WG,
  THIS_WEEK_HORIZON_DAYS,
  mergeThisWeek,
  validateActionInput,
} from '../../shared/publicActions.js'

export function pilotWorkingGroup(env = process.env) {
  const slug = String(env.PUBLIC_ACTIONS_PILOT_WG || DEFAULT_PILOT_WG).trim()
  const name = groupName(slug)
  return name ? { slug, name } : null
}

export function actionError(status, code, message, fields = null) {
  return Object.assign(new Error(message), {
    status,
    code,
    ...(fields ? { fields } : {}),
  })
}

function database() {
  const pool = getPool()
  if (!pool)
    throw actionError(
      503,
      'storage_unavailable',
      'Public actions need the Hub database.',
    )
  return pool
}

/** Row → camelCase shape used by the selection rule and the member UI. */
export function publicActionRow(row) {
  return {
    id: row.id,
    workingGroup: { slug: row.wg_slug, name: groupName(row.wg_slug) },
    title: row.title,
    sourceUrl: row.source_url,
    deadlineAt:
      row.deadline_at instanceof Date
        ? row.deadline_at.toISOString()
        : row.deadline_at,
    deadlineZone: row.deadline_zone,
    ownerTeam: row.owner_team,
    nextActionUrl: row.next_action_url,
    nextActionLabel: row.next_action_label,
    status: row.status,
    visibility: row.visibility,
    version: row.version,
    createdBy: row.created_by,
    reviewedAt:
      row.reviewed_at instanceof Date
        ? row.reviewed_at.toISOString()
        : row.reviewed_at,
    reviewedBy: row.reviewed_by,
    reviewNote: row.review_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/**
 * Public "This week" list. The SQL already excludes drafts, member-only,
 * unreviewed, expired and distant rows; selectThisWeek re-checks every rule
 * and emits only whitelisted public fields.
 */
export async function listThisWeek({ now = Date.now() } = {}) {
  const pool = getPool()
  const pilot = pilotWorkingGroup()
  if (!pool) return { items: mergeThisWeek([], UNFCCC_FILINGS, now), pilot }
  const { rows } = await pool.query(
    `SELECT * FROM public_actions
      WHERE status = 'open'
        AND visibility = 'public'
        AND reviewed_at IS NOT NULL
        AND reviewed_by IS NOT NULL
        AND reviewed_at <= $1
        AND deadline_at > $1
        AND deadline_at <= $1 + make_interval(days => $2)
      ORDER BY deadline_at
      LIMIT 20`,
    [new Date(now), THIS_WEEK_HORIZON_DAYS],
  )
  // Curated UNFCCC filings count as reviewed (16 Dec 2026 decision). Only the
  // curated catalogue is read, so event or editor links never reach this list.
  return {
    items: mergeThisWeek(rows.map(publicActionRow), UNFCCC_FILINGS, now),
    pilot,
  }
}

export async function getActionRow(id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) return null
  const { rows } = await database().query(
    'SELECT * FROM public_actions WHERE id = $1',
    [id],
  )
  return rows[0] || null
}

export async function listGroupActions(wg) {
  const { rows } = await database().query(
    'SELECT * FROM public_actions WHERE wg_slug = $1 ORDER BY created_at DESC LIMIT 100',
    [wg],
  )
  return rows.map(publicActionRow)
}

export async function listReviewQueue() {
  const { rows } = await database().query(
    `SELECT * FROM public_actions WHERE status = 'pending_review'
      ORDER BY deadline_at LIMIT 100`,
  )
  return rows.map(publicActionRow)
}

function validated(input) {
  const result = validateActionInput(input)
  if (result.fields)
    throw actionError(
      400,
      'validation',
      'Please fix the highlighted fields.',
      result.fields,
    )
  return result.value
}

/** A Contact Point submits an action; it waits for independent review. */
export async function createAction({ actor, wg, input }) {
  const value = validated(input)
  const status = input?.draft === true ? 'draft' : 'pending_review'
  const { rows } = await database().query(
    `INSERT INTO public_actions
      (wg_slug,title,source_url,deadline_at,deadline_zone,owner_team,
       next_action_url,next_action_label,status,visibility,created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [
      wg,
      value.title,
      value.sourceUrl,
      value.deadlineAt,
      value.deadlineZone,
      value.ownerTeam,
      value.nextActionUrl,
      value.nextActionLabel,
      status,
      value.visibility,
      actor.id,
    ],
  )
  return publicActionRow(rows[0])
}

/**
 * Any edit sends the action back for review: a changed deadline, source or
 * visibility must never stay public on an old approval.
 */
export async function updateAction({ actor, row, input, expectedVersion }) {
  const value = validated(input)
  const status = input?.draft === true ? 'draft' : 'pending_review'
  const { rows } = await database().query(
    `UPDATE public_actions SET
       title=$3, source_url=$4, deadline_at=$5, deadline_zone=$6,
       owner_team=$7, next_action_url=$8, next_action_label=$9,
       visibility=$10, status=$11, updated_by=$12, updated_at=now(),
       version=version+1, reviewed_at=NULL, reviewed_by=NULL, review_note=NULL
     WHERE id=$1 AND version=$2 AND status NOT IN ('withdrawn') RETURNING *`,
    [
      row.id,
      expectedVersion,
      value.title,
      value.sourceUrl,
      value.deadlineAt,
      value.deadlineZone,
      value.ownerTeam,
      value.nextActionUrl,
      value.nextActionLabel,
      value.visibility,
      status,
      actor.id,
    ],
  )
  if (!rows[0])
    throw actionError(
      409,
      'conflict',
      'This action changed. Reload it and try again.',
    )
  return publicActionRow(rows[0])
}

/** A designated reviewer (not the submitter) publishes or declines. */
export async function reviewAction({
  actor,
  row,
  decision,
  note,
  expectedVersion,
  now = new Date(),
}) {
  if (String(row.created_by) === String(actor.id))
    throw actionError(
      403,
      'separation_of_duties',
      'Another reviewer must check an action you submitted.',
    )
  if (row.status !== 'pending_review')
    throw actionError(
      409,
      'conflict',
      'Only actions awaiting review can be reviewed.',
    )
  if (!['publish', 'decline'].includes(decision))
    throw actionError(400, 'validation', 'Choose publish or decline.')
  const reason = String(note || '')
    .trim()
    .slice(0, 500)
  if (reason.length < 8)
    throw actionError(
      400,
      'validation',
      'Say what you checked (official source, deadline, visibility) in at least 8 characters.',
    )
  if (decision === 'publish' && new Date(row.deadline_at) <= now)
    throw actionError(
      409,
      'expired',
      'The deadline has passed; ask for an update.',
    )
  const { rows } = await database().query(
    `UPDATE public_actions SET
       status=$3, reviewed_by=$4, reviewed_at=$5, review_note=$6,
       updated_at=now(), version=version+1
     WHERE id=$1 AND version=$2 AND status='pending_review' RETURNING *`,
    [
      row.id,
      expectedVersion,
      decision === 'publish' ? 'open' : 'draft',
      actor.id,
      now,
      reason,
    ],
  )
  if (!rows[0])
    throw actionError(
      409,
      'conflict',
      'This action changed. Reload it and review the current version.',
    )
  return publicActionRow(rows[0])
}

export async function closeAction({ actor, row, withdraw = false }) {
  const { rows } = await database().query(
    `UPDATE public_actions SET status=$2, updated_by=$3, updated_at=now(),
       version=version+1 WHERE id=$1 AND status NOT IN ('closed','withdrawn')
     RETURNING *`,
    [row.id, withdraw ? 'withdrawn' : 'closed', actor.id],
  )
  if (!rows[0])
    throw actionError(409, 'conflict', 'This action is already closed.')
  return publicActionRow(rows[0])
}
