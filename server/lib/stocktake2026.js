import { getPool } from './db.js'
import { loadMandateRoster, mandatesForEmail } from './mandateRoster.js'
import {
  parseSubmissionLinks,
  stocktakeTargets,
  submissionMissionAccess,
  targetKey,
  validateStocktake,
} from '../../shared/stocktake2026.js'

function fail(status, code, message, fields) {
  const error = new Error(message)
  error.status = status
  error.code = code
  error.fields = fields
  return error
}

function view(row, accountId) {
  return {
    id: row.id,
    slug: row.body_slug,
    label: row.body_label,
    track: row.track,
    confirmer: row.confirmer,
    focus: row.focus,
    links: row.links,
    cop31: row.cop31,
    towardCop32: row.toward_cop32,
    createdAt: row.created_at,
    own: String(row.account_id) === String(accountId),
  }
}

export function targetsForAccount(account) {
  return stocktakeTargets(mandatesForEmail(account?.email))
}

export async function listStocktake(account) {
  const targets = targetsForAccount(account)
  const pool = getPool()
  if (!pool) return { targets, entries: [], focalPoint: false }
  const focalPoint = mandatesForEmail(account.email).some(
    (item) => item.kind === 'focal_point',
  )
  const slugs = [...new Set(targets.map((item) => item.slug))]
  const { rows } = await pool.query(
    `SELECT id, account_id, body_slug, body_label, track, confirmer, focus, links, cop31, toward_cop32, created_at
       FROM stocktake_2026_entries
      WHERE ($2::boolean AND body_slug = ANY($3::text[]))
         OR account_id = $1
      ORDER BY created_at DESC
      LIMIT 80`,
    [account.id, slugs.length > 0, slugs],
  )
  return {
    targets,
    focalPoint,
    entries: rows.map((row) => view(row, account.id)),
  }
}

export async function addStocktake(account, input) {
  const targets = targetsForAccount(account)
  if (!targets.length) {
    throw fail(
      403,
      'forbidden',
      'This account has no working-group record to file.',
    )
  }
  const parsed = validateStocktake(input, targets)
  if (!parsed.ok) {
    throw fail(
      400,
      'validation',
      'Check the record and try again.',
      parsed.fields,
    )
  }
  const pool = getPool()
  if (!pool)
    throw fail(503, 'unavailable', 'The 2026 record is not available yet.')
  const value = parsed.value
  const { rows } = await pool.query(
    `INSERT INTO stocktake_2026_entries
       (account_id, body_slug, body_label, track, confirmer, focus, links, cop31, toward_cop32)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id, account_id, body_slug, body_label, track, confirmer, focus, links, cop31, toward_cop32, created_at`,
    [
      account.id,
      value.slug,
      value.label,
      value.track,
      value.confirmer,
      value.focus,
      value.links,
      value.cop31,
      value.towardCop32,
    ],
  )
  return view(rows[0], account.id)
}

function submissionMissionPool() {
  const pool = getPool()
  if (!pool)
    throw fail(503, 'unavailable', 'Submission reporting is unavailable.')
  return pool
}

function submissionReport(row) {
  return {
    target: targetKey({ slug: row.body_slug, track: row.track }),
    links: row.links,
    version: row.version,
  }
}

export async function listStocktakeSubmissions(account) {
  const { targets, focalPoint } = submissionMissionAccess(account)
  const reviewTargets = focalPoint
    ? stocktakeTargets(loadMandateRoster().mandates)
    : []
  const keys = [...targets, ...reviewTargets].map(targetKey)
  if (!keys.length) return { targets, reviewTargets, reports: [] }

  const { rows } = await submissionMissionPool().query(
    `SELECT body_slug, track, links, version
       FROM stocktake_2026_submissions
      WHERE body_slug || ':' || track = ANY($1::text[])`,
    [keys],
  )
  return { targets, reviewTargets, reports: rows.map(submissionReport) }
}

export async function saveStocktakeSubmissions(account, input) {
  const { targets } = submissionMissionAccess(account)
  const target = targets.find((item) => targetKey(item) === input.target)
  if (!target)
    throw fail(403, 'forbidden', 'You can only report for your assigned group.')
  const { links, error } = parseSubmissionLinks(
    input.links,
    input.noSubmissions,
  )
  if (error) throw fail(400, 'validation', error)
  if (
    !Number.isInteger(input.version) ||
    input.version < 0 ||
    input.version >= 2147483647
  ) {
    throw fail(400, 'validation', 'Reload the saved report before updating it.')
  }

  const pool = submissionMissionPool()
  const params = [target.slug, target.track, links, account.id]
  const { rows } =
    input.version === 0
      ? await pool.query(
          `INSERT INTO stocktake_2026_submissions (body_slug, track, links, updated_by)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (body_slug, track) DO NOTHING
         RETURNING body_slug, track, links, version`,
          params,
        )
      : await pool.query(
          `UPDATE stocktake_2026_submissions
            SET links = $3, updated_by = $4, version = version + 1
          WHERE body_slug = $1 AND track = $2 AND version = $5
          RETURNING body_slug, track, links, version`,
          [...params, input.version],
        )
  if (!rows.length) {
    throw fail(
      409,
      'conflict',
      'The saved report changed. Copy your edits before reloading it.',
    )
  }
  return submissionReport(rows[0])
}
