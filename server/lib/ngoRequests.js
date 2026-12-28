// Requests an organisation sends to YOUNGO, and the staff inbox that answers
// them. A request reaches staff only once submitted_at is set; reminders and
// requests written before the inbox existed stay with the organisation.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { getPool } from './db.js'
import { readJson, writeJson } from './jsonFile.js'
import {
  NGO_REQUEST_KINDS,
  PRIVATE_REQUEST_KIND,
} from '../../shared/ngoRequests.js'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../data',
)
const requestsPath = path.join(dataDir, 'ngo-requests.json')
const accountsPath = path.join(dataDir, 'hub-accounts.json')

const KINDS = new Set(NGO_REQUEST_KINDS.map((item) => item.value))
const STAFF_STATUSES = ['open', 'in_progress', 'done', 'declined']
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const usableId = (id) => !getPool() || UUID.test(String(id))

function invalid(message) {
  return Object.assign(new Error(message), { status: 400, code: 'validation' })
}

/** Clean request fields, or throw a 400 that names the problem. */
export function normalizeNgoRequest(input) {
  const kind = String(input?.kind || '')
  const title = String(input?.title || '').trim()
  const body = String(input?.body || '').trim()
  if (!KINDS.has(kind)) throw invalid('Choose a type of request.')
  if (!title) throw invalid('Write a title.')
  if (title.length > 200) throw invalid('Keep the title under 200 characters.')
  if (body.length > 5000) throw invalid('Keep the notes under 5000 characters.')
  let deadlineAt = null
  if (input?.deadlineAt) {
    const at = new Date(input.deadlineAt)
    if (Number.isNaN(at.getTime())) throw invalid('Check the deadline.')
    deadlineAt = at.toISOString()
  }
  return { kind, title, body: body || null, deadlineAt }
}

export async function listNgoRequests(orgAccountId) {
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      'SELECT * FROM ngo_requests WHERE org_account_id = $1 ORDER BY created_at DESC LIMIT 100',
      [orgAccountId],
    )
    return rows
  }
  return readJson(requestsPath, []).filter(
    (row) => row.org_account_id === orgAccountId,
  )
}

export async function addNgoRequest(request) {
  const now = new Date().toISOString()
  const submittedAt = request.kind === PRIVATE_REQUEST_KIND ? null : now
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      `INSERT INTO ngo_requests
         (org_account_id, kind, title, body, deadline_at, created_by, submitted_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        request.orgAccountId,
        request.kind,
        request.title,
        request.body,
        request.deadlineAt,
        request.createdBy,
        submittedAt,
      ],
    )
    return rows[0]
  }
  const row = {
    id: randomUUID(),
    org_account_id: request.orgAccountId,
    kind: request.kind,
    title: request.title,
    body: request.body,
    deadline_at: request.deadlineAt,
    status: 'open',
    created_by: request.createdBy,
    created_at: now,
    submitted_at: submittedAt,
    staff_note: null,
    handled_by: null,
    updated_at: now,
  }
  const list = readJson(requestsPath, [])
  list.unshift(row)
  writeJson(requestsPath, list)
  return row
}

/** Send a request that only the organisation could see so far. */
export async function submitNgoRequest(id, orgAccountId) {
  if (!usableId(id)) return null
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      `UPDATE ngo_requests SET submitted_at = now(), updated_at = now()
       WHERE id = $1 AND org_account_id = $2 AND submitted_at IS NULL
         AND kind <> $3 AND status IN ('open', 'in_progress')
       RETURNING *`,
      [id, orgAccountId, PRIVATE_REQUEST_KIND],
    )
    return rows[0] || null
  }
  const list = readJson(requestsPath, [])
  const row = list.find(
    (item) =>
      item.id === id &&
      item.org_account_id === orgAccountId &&
      !item.submitted_at &&
      item.kind !== PRIVATE_REQUEST_KIND &&
      ['open', 'in_progress'].includes(item.status),
  )
  if (!row) return null
  row.submitted_at = row.updated_at = new Date().toISOString()
  writeJson(requestsPath, list)
  return row
}

/** The organisation closes or reopens its own request. */
export async function updateNgoRequestStatus(id, status, orgAccountId) {
  if (!usableId(id)) return null
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      `UPDATE ngo_requests SET status = $1, updated_at = now()
       WHERE id = $2 AND org_account_id = $3 RETURNING *`,
      [status, id, orgAccountId],
    )
    return rows[0] || null
  }
  const list = readJson(requestsPath, [])
  const row = list.find(
    (item) => item.id === id && item.org_account_id === orgAccountId,
  )
  if (!row) return null
  row.status = status
  row.updated_at = new Date().toISOString()
  writeJson(requestsPath, list)
  return row
}

function inboxView(row) {
  return {
    id: row.id,
    orgAccountId: row.org_account_id,
    organizationName: row.organization_name || 'Unknown organisation',
    kind: row.kind,
    title: row.title,
    body: row.body || '',
    deadlineAt: row.deadline_at || null,
    status: row.status,
    staffNote: row.staff_note || '',
    submittedAt: row.submitted_at,
    updatedAt: row.updated_at,
  }
}

const isWaiting = (row) => ['open', 'in_progress'].includes(row.status)

/** Everything organisations have sent, waiting requests first. */
export async function listNgoRequestInbox() {
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      `SELECT r.*, COALESCE(o.organization_name, o.name) AS organization_name
       FROM ngo_requests r JOIN hub_accounts o ON o.id = r.org_account_id
       WHERE r.submitted_at IS NOT NULL
       ORDER BY (r.status IN ('open', 'in_progress')) DESC,
                CASE WHEN r.status IN ('open', 'in_progress') THEN r.submitted_at END ASC,
                r.updated_at DESC
       LIMIT 300`,
    )
    return rows.map(inboxView)
  }
  const accounts = readJson(accountsPath, [])
  return readJson(requestsPath, [])
    .filter((row) => row.submitted_at)
    .sort(
      (a, b) =>
        Number(isWaiting(b)) - Number(isWaiting(a)) ||
        String(a.submitted_at).localeCompare(String(b.submitted_at)),
    )
    .map((row) => {
      const org = accounts.find((item) => item.id === row.org_account_id)
      return inboxView({
        ...row,
        organization_name: org?.organization_name || org?.name,
      })
    })
}

/** Staff answer. Returns { before, item }, or null for an unknown request. */
export async function answerNgoRequest({ id, status, note, actorId }) {
  if (!STAFF_STATUSES.includes(status))
    throw invalid('Choose a status for this request.')
  const text = String(note || '').trim()
  if (text.length > 1000) throw invalid('Keep the reply under 1000 characters.')
  if (status === 'declined' && text.length < 3)
    throw invalid('Tell the organisation why the request is declined.')
  if (!usableId(id)) return null
  const current = (await listOne(id)) || null
  if (!current) return null
  const pool = getPool()
  if (pool) {
    await pool.query(
      `UPDATE ngo_requests
       SET status = $2, staff_note = $3, handled_by = $4, updated_at = now()
       WHERE id = $1`,
      [id, status, text || null, actorId],
    )
  } else {
    const list = readJson(requestsPath, [])
    Object.assign(
      list.find((row) => row.id === id),
      {
        status,
        staff_note: text || null,
        handled_by: actorId,
        updated_at: new Date().toISOString(),
      },
    )
    writeJson(requestsPath, list)
  }
  return { before: current, item: await listOne(id) }
}

async function listOne(id) {
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      `SELECT r.*, COALESCE(o.organization_name, o.name) AS organization_name
       FROM ngo_requests r JOIN hub_accounts o ON o.id = r.org_account_id
       WHERE r.id = $1 AND r.submitted_at IS NOT NULL`,
      [id],
    )
    return rows[0] ? inboxView(rows[0]) : null
  }
  return (await listNgoRequestInbox()).find((row) => row.id === id) || null
}
