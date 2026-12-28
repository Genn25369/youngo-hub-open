import { createHash } from 'node:crypto'
import { getPool } from './db.js'
import { recordAudit } from './audit.js'
import {
  addSourceVersion,
  assertWgManager,
  getBriefing,
  proposeUpdate,
  registerSource,
} from './collectiveBrain.js'

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i
const CAVEAT = 'Extracted from the approved note. Not an endorsed position.'
const SECTION_FIELDS = [
  [/next step/i, 'next_steps'],
  [/challenge|bottleneck/i, 'blockers'],
  [/position|priority agenda|negotiation track/i, 'priorities'],
]

function fail(status, code, message) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function rethrow(error) {
  if (error?.status) throw error
  if (error?.code === '42P01') {
    throw fail(
      503,
      'collective_brain_unavailable',
      'Collective brain is not available.',
    )
  }
  throw error
}

function requirePool() {
  const pool = getPool()
  if (!pool) {
    throw fail(
      503,
      'collective_brain_unavailable',
      'Collective brain is not available.',
    )
  }
  return pool
}

export function paragraphsFromMinutes(body) {
  return String(body ?? '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(
      (line) => line.length >= 20 && line.length <= 2000 && !EMAIL.test(line),
    )
    .slice(0, 3)
}

function fieldForSection(heading) {
  for (const [pattern, field] of SECTION_FIELDS) {
    if (pattern.test(heading)) return field
  }
  return 'progress'
}

export function claimsFromMinutes(body) {
  const source = String(body ?? '')
  let section = 'Note'
  let field = 'progress'
  let item = 0
  const found = []
  for (const raw of source.split('\n')) {
    const line = raw.trim()
    const heading = line.match(/^#{1,6}\s+(.+)$/)
    if (heading) {
      section = heading[1].trim()
      field = fieldForSection(section)
      item = 0
      continue
    }
    if (!line || line === '---') continue
    const text = line
      .replace(/^[-*]\s+/, '')
      .replace(/^\d+\.\s+/, '')
      .trim()
    if (text.length < 20 || text.length > 2000 || EMAIL.test(text)) continue
    if (!source.includes(text)) continue
    item += 1
    found.push({
      field,
      text,
      locator: `${section} / item ${item}`,
      caveat: CAVEAT,
    })
  }
  const sections = []
  for (const claim of found) {
    const current = sections[sections.length - 1]
    const sectionName = claim.locator.split(' / ')[0]
    if (!current || current.name !== sectionName) {
      sections.push({ name: sectionName, claims: [claim] })
    } else {
      current.claims.push(claim)
    }
  }
  const selected = []
  for (const section of sections) {
    selected.push(...section.claims.slice(0, 2))
    if (selected.length >= 20) break
  }
  return selected.slice(0, 20)
}

async function loadGrant(grantId) {
  const pool = requirePool()
  try {
    const { rows } = await pool.query(
      `SELECT id, wg_slug, service_name, permitted_action, owner_account_id,
              expires_at, revoked_at
         FROM collective_job_grants
        WHERE id = $1`,
      [grantId],
    )
    if (!rows[0]) throw fail(404, 'not_found', 'Job grant not found.')
    return rows[0]
  } catch (error) {
    rethrow(error)
  }
}

function assertGrantUsable(grant) {
  if (grant.revoked_at) {
    throw fail(403, 'grant_revoked', 'This job grant has been revoked.')
  }
  if (new Date(grant.expires_at).getTime() <= Date.now()) {
    throw fail(403, 'grant_expired', 'This job grant has expired.')
  }
  if (grant.permitted_action !== 'ingest_text') {
    throw fail(403, 'forbidden', 'This job grant cannot ingest text.')
  }
}

export async function issueJobGrant({
  wgSlug,
  serviceName,
  ownerAccountId,
  expiresAt,
}) {
  await assertWgManager(ownerAccountId, wgSlug)
  const name = String(serviceName ?? '').trim()
  if (!name || name.length > 80) {
    throw fail(400, 'invalid_service', 'A service name is required.')
  }
  const expiry = new Date(expiresAt)
  if (Number.isNaN(expiry.getTime()) || expiry.getTime() <= Date.now()) {
    throw fail(400, 'invalid_expiry', 'The grant expiry must be in the future.')
  }
  const pool = requirePool()
  try {
    const { rows } = await pool.query(
      `INSERT INTO collective_job_grants(
         wg_slug, service_name, permitted_action, owner_account_id, expires_at
       ) VALUES ($1, $2, 'ingest_text', $3, $4)
       RETURNING id, expires_at`,
      [wgSlug, name, ownerAccountId, expiry.toISOString()],
    )
    await recordAudit({
      actorId: ownerAccountId,
      action: 'collective.grant_issued',
      targetType: 'collective_job_grant',
      targetId: rows[0].id,
      after: { grantId: rows[0].id, wgSlug, serviceName: name },
    })
    return {
      grantId: rows[0].id,
      wgSlug,
      serviceName: name,
      expiresAt: rows[0].expires_at,
    }
  } catch (error) {
    rethrow(error)
  }
}

export async function revokeJobGrant({ grantId, actorAccountId, reason }) {
  const grant = await loadGrant(grantId)
  await assertWgManager(actorAccountId, grant.wg_slug)
  const pool = requirePool()
  const { rows } = await pool.query(
    `UPDATE collective_job_grants
        SET revoked_at = now(), revoked_reason = $2
      WHERE id = $1 AND revoked_at IS NULL
      RETURNING id`,
    [
      grantId,
      String(reason ?? '')
        .trim()
        .slice(0, 200) || null,
    ],
  )
  if (!rows[0]) {
    return { grantId, revoked: true }
  }
  await recordAudit({
    actorId: actorAccountId,
    action: 'collective.grant_revoked',
    targetType: 'collective_job_grant',
    targetId: grantId,
    after: { grantId, wgSlug: grant.wg_slug },
  })
  return { grantId, revoked: true }
}

export async function ingestApprovedText({
  grantId,
  actorAccountId,
  title,
  body,
  reportingPeriod,
  idempotencyKey,
  audience = 'public',
}) {
  const grant = await loadGrant(grantId)
  if (String(actorAccountId) !== String(grant.owner_account_id)) {
    throw fail(403, 'forbidden', 'This grant belongs to another account.')
  }
  assertGrantUsable(grant)
  await assertWgManager(grant.owner_account_id, grant.wg_slug)
  const key = String(idempotencyKey ?? '').trim()
  if (!key || key.length > 200) {
    throw fail(400, 'invalid_idempotency_key', 'Idempotency key is required.')
  }
  const contentHash = createHash('sha256')
    .update(String(body ?? ''))
    .digest('hex')
  const pool = requirePool()
  const existing = await pool.query(
    `SELECT id, content_hash, candidate_id, state
       FROM collective_jobs
      WHERE grant_id = $1 AND idempotency_key = $2`,
    [grantId, key],
  )
  if (existing.rows[0]) {
    if (existing.rows[0].content_hash !== contentHash) {
      throw fail(
        409,
        'idempotency_conflict',
        'This idempotency key was already used for a different note.',
      )
    }
    return {
      jobId: existing.rows[0].id,
      candidateId: existing.rows[0].candidate_id,
      state: existing.rows[0].state,
    }
  }

  const extracted = claimsFromMinutes(body)
  if (!extracted.length) {
    throw fail(400, 'no_claims', 'The note has no usable paragraph to cite.')
  }
  const storedAudience = audience === 'wg' ? 'wg' : 'public'
  const source = await registerSource({
    wgSlug: grant.wg_slug,
    title,
    audience: storedAudience,
    ownerAccountId: grant.owner_account_id,
  })
  const version = await addSourceVersion({
    sourceId: source.sourceId,
    wgSlug: grant.wg_slug,
    title,
    body: String(body),
    passages: extracted.map((claim) => ({
      locator: claim.locator,
      excerpt: claim.text,
    })),
    actorAccountId: grant.owner_account_id,
  })
  const briefing = await getBriefing({
    wgSlug: grant.wg_slug,
    accountId: grant.owner_account_id,
  })
  const proposed = await proposeUpdate({
    wgSlug: grant.wg_slug,
    baseVersionId: briefing.id,
    reportingPeriod,
    claims: extracted.map((claim, index) => ({
      field: claim.field,
      text: claim.text,
      passageId: version.passages[index].id,
      caveat: claim.caveat,
    })),
    workItems: [],
    actorAccountId: grant.owner_account_id,
    idempotencyKey: `ingest:${grantId}:${key}`,
  })
  try {
    const inserted = await pool.query(
      `INSERT INTO collective_jobs(
         grant_id, idempotency_key, content_hash, state, candidate_id
       ) VALUES ($1, $2, $3, 'proposed', $4)
       RETURNING id`,
      [grantId, key, contentHash, proposed.candidateId],
    )
    await recordAudit({
      actorId: grant.owner_account_id,
      action: 'collective.job_proposed',
      targetType: 'collective_job',
      targetId: inserted.rows[0].id,
      after: {
        jobId: inserted.rows[0].id,
        grantId,
        candidateId: proposed.candidateId,
      },
    })
    return {
      jobId: inserted.rows[0].id,
      candidateId: proposed.candidateId,
      state: 'proposed',
    }
  } catch (error) {
    if (error?.code !== '23505') rethrow(error)
    const raced = await pool.query(
      `SELECT id, content_hash, candidate_id, state
         FROM collective_jobs
        WHERE grant_id = $1 AND idempotency_key = $2`,
      [grantId, key],
    )
    if (raced.rows[0]?.content_hash !== contentHash) {
      throw fail(
        409,
        'idempotency_conflict',
        'This idempotency key was already used for a different note.',
      )
    }
    return {
      jobId: raced.rows[0].id,
      candidateId: raced.rows[0].candidate_id,
      state: raced.rows[0].state,
    }
  }
}
