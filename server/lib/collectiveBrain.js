import { createHash } from 'node:crypto'
import { getPool } from './db.js'
import { recordAudit } from './audit.js'
import { WORKING_GROUPS } from '../../shared/workingGroups.js'

const CLAIM_FIELDS = new Set([
  'priorities',
  'progress',
  'blockers',
  'next_steps',
])
const WORK_ITEM_STATUSES = new Set(['open', 'done', 'rejected'])
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i
const NO_BRIEFING = 'No accepted update for this working group.'
const OUT_OF_SCOPE = "Some claims are outside this account's scope."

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
  if (error?.code === '22P02') {
    throw fail(400, 'invalid_id', 'An identifier is invalid.')
  }
  if (error?.code === '23503') {
    throw fail(400, 'invalid_reference', 'A referenced record does not exist.')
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

async function query(runner, sql, params) {
  try {
    return await runner.query(sql, params)
  } catch (error) {
    rethrow(error)
  }
}

function assertKnownGroup(wgSlug) {
  if (!WORKING_GROUPS.some((group) => group.slug === wgSlug)) {
    throw fail(400, 'unknown_group', 'Unknown working group.')
  }
}

function cleanTitle(title) {
  const value = String(title ?? '').trim()
  if (!value || value.length > 200) {
    throw fail(
      400,
      'invalid_title',
      'A title is required and must be at most 200 characters.',
    )
  }
  return value
}

function cleanAudience(audience) {
  const value = String(audience ?? '').trim()
  // Member routes say working_group. The column stores wg.
  if (value === 'working_group') return 'wg'
  if (value !== 'public' && value !== 'wg') {
    throw fail(400, 'invalid_audience', 'Audience must be public or wg.')
  }
  return value
}

function hasEmail(value) {
  return EMAIL.test(String(value ?? ''))
}

function cleanPassage(passage) {
  if (!passage || typeof passage !== 'object') {
    throw fail(
      400,
      'invalid_passage',
      'A passage needs a locator and an excerpt.',
    )
  }
  const locator = String(passage.locator ?? passage.id ?? '').trim()
  const excerpt = String(passage.excerpt ?? passage.text ?? '').trim()
  if (!locator || locator.length > 500) {
    throw fail(400, 'invalid_passage', 'A passage locator is required.')
  }
  if (!excerpt || excerpt.length > 2000) {
    throw fail(
      400,
      'invalid_passage',
      'An excerpt must be 1 to 2000 characters.',
    )
  }
  if (hasEmail(excerpt)) {
    throw fail(
      400,
      'personal_data',
      'An excerpt cannot contain an email address.',
    )
  }
  return { locator, excerpt }
}

function cleanPeriod(value) {
  const period = String(value ?? '').trim()
  if (!period || period.length > 200) {
    throw fail(
      400,
      'invalid_reporting_period',
      'A reporting period is required.',
    )
  }
  return period
}

function normalizeClaims(claims) {
  if (!Array.isArray(claims) || claims.length < 1 || claims.length > 20) {
    throw fail(400, 'invalid_claims', 'A proposal needs 1 to 20 claims.')
  }
  return claims.map((claim) => {
    if (!claim || typeof claim !== 'object') {
      throw fail(400, 'invalid_claim', 'A claim is incomplete.')
    }
    const field = String(claim.field ?? '').trim()
    if (!CLAIM_FIELDS.has(field)) {
      throw fail(400, 'invalid_claim', 'A claim field is not valid.')
    }
    if (typeof claim.text !== 'string' || !claim.text.trim()) {
      throw fail(400, 'invalid_claim', 'A claim needs text.')
    }
    if (claim.text.length > 2000) {
      throw fail(
        400,
        'invalid_claim',
        'Claim text must be at most 2000 characters.',
      )
    }
    if (hasEmail(claim.text)) {
      throw fail(
        400,
        'personal_data',
        'Claim text cannot contain an email address.',
      )
    }
    const caveat = String(claim.caveat ?? '').trim()
    if (!caveat || caveat.length > 2000) {
      throw fail(400, 'invalid_claim', 'A claim needs a caveat.')
    }
    const passageId = String(claim.passageId ?? '').trim()
    if (!passageId) throw fail(400, 'invalid_claim', 'A claim needs a passage.')
    return { field, text: claim.text, passageId, caveat }
  })
}

function normalizeWorkItems(workItems) {
  const items = workItems == null ? [] : workItems
  if (!Array.isArray(items) || items.length > 50) {
    throw fail(
      400,
      'invalid_work_items',
      'Work items must be a list of at most 50.',
    )
  }
  return items.map((item) => {
    if (!item || typeof item !== 'object') {
      throw fail(400, 'invalid_work_item', 'A work item needs a title.')
    }
    const title = String(item.title ?? '').trim()
    if (!title || title.length > 200) {
      throw fail(400, 'invalid_work_item', 'A work item title is required.')
    }
    const status =
      item.status == null || item.status === '' ? 'open' : String(item.status)
    if (!WORK_ITEM_STATUSES.has(status)) {
      throw fail(400, 'invalid_work_item', 'A work item status is not valid.')
    }
    const passageId = item.passageId ? String(item.passageId).trim() : null
    return { title, status, passageId }
  })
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

function iso(value) {
  if (value instanceof Date) return value.toISOString()
  return value ?? null
}

function sameId(left, right) {
  return String(left || '') === String(right || '')
}

export function excerptIsContained(body, excerpt) {
  const needle = String(excerpt ?? '').trim()
  if (!needle) return false
  return String(body ?? '').includes(needle)
}

export function reviewDecisionError({
  proposerAccountId,
  reviewerAccountId,
  baseVersionId,
  currentVersionId,
}) {
  if (String(reviewerAccountId) === String(proposerAccountId)) {
    return { status: 403, code: 'self_review' }
  }
  if (String(baseVersionId || '') !== String(currentVersionId || '')) {
    return { status: 409, code: 'stale_target' }
  }
  return null
}

export async function assertWgManager(accountId, wgSlug) {
  assertKnownGroup(wgSlug)
  const pool = requirePool()
  try {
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
    if (!rows[0])
      throw fail(
        403,
        'forbidden',
        'This working group is not managed by this account.',
      )
  } catch (error) {
    rethrow(error)
  }
}

async function isHubAdmin(accountId) {
  if (!accountId) return false
  const pool = requirePool()
  const { rows } = await query(
    pool,
    `SELECT 1 FROM hub_accounts
      WHERE id = $1 AND role = 'admin' AND hub_access_status <> 'suspended'
      LIMIT 1`,
    [accountId],
  )
  return Boolean(rows[0])
}

// Review, apply and the candidate queue are open to the working group's
// contacts and leads and to Hub admins. Proposing still needs a manager.
export async function assertWgReviewer(accountId, wgSlug) {
  assertKnownGroup(wgSlug)
  if (await isManager(accountId, wgSlug)) return
  if (await isHubAdmin(accountId)) return
  throw fail(
    403,
    'forbidden',
    'This working group is not managed by this account.',
  )
}

async function isReviewer(accountId, wgSlug) {
  try {
    await assertWgReviewer(accountId, wgSlug)
    return true
  } catch (error) {
    if (error.code === 'forbidden') return false
    throw error
  }
}

async function isManager(accountId, wgSlug) {
  try {
    await assertWgManager(accountId, wgSlug)
    return true
  } catch (error) {
    if (error.code === 'forbidden') return false
    throw error
  }
}

async function latestBriefingId(runner, wgSlug) {
  const { rows } = await query(
    runner,
    `SELECT id FROM collective_briefings
      WHERE wg_slug = $1
      ORDER BY version_number DESC
      LIMIT 1`,
    [wgSlug],
  )
  return rows[0]?.id || null
}

async function resolvePassages(runner, wgSlug, ids) {
  const unique = [...new Set(ids.filter(Boolean))]
  const found = new Map()
  if (!unique.length) return found
  const { rows } = await query(
    runner,
    `SELECT p.id, p.locator
       FROM collective_passages p
       JOIN collective_source_versions v ON v.id = p.source_version_id
       JOIN collective_sources s ON s.id = v.source_id
      WHERE v.wg_slug = $1
        AND s.wg_slug = $1
        AND s.status = 'active'
        AND (p.id::text = ANY($2::text[]) OR p.locator = ANY($2::text[]))`,
    [wgSlug, unique],
  )
  for (const row of rows) {
    found.set(row.id, row.id)
    if (!found.has(row.locator)) found.set(row.locator, row.id)
  }
  return found
}

function requireResolved(found, passageId, message) {
  const id = found.get(passageId)
  if (!id) throw fail(400, 'passage_unavailable', message)
  return id
}

export async function registerSource({
  wgSlug,
  title,
  audience,
  ownerAccountId,
}) {
  await assertWgManager(ownerAccountId, wgSlug)
  return insertSource({ wgSlug, title, audience, ownerAccountId })
}

const SERVICE_NAME = /^[a-z][a-z0-9-]{2,63}$/

function cleanServiceName(serviceName) {
  const value = String(serviceName ?? '').trim()
  if (!SERVICE_NAME.test(value))
    throw fail(400, 'invalid_service', 'A service name is not valid.')
  return value
}

// Server-side services (never a route) can register sources and propose.
// They cannot review or apply: those still need a different person.
export async function registerServiceSource({
  wgSlug,
  title,
  audience,
  serviceName,
}) {
  assertKnownGroup(wgSlug)
  return insertSource({
    wgSlug,
    title,
    audience,
    serviceName: cleanServiceName(serviceName),
  })
}

async function insertSource({
  wgSlug,
  title,
  audience,
  ownerAccountId = null,
  serviceName = null,
}) {
  const clean = cleanTitle(title)
  const storedAudience = cleanAudience(audience)
  const pool = requirePool()
  try {
    const { rows } = await pool.query(
      `INSERT INTO collective_sources(
         wg_slug, title, audience, owner_account_id, service_name
       ) VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [wgSlug, clean, storedAudience, ownerAccountId, serviceName],
    )
    return {
      sourceId: rows[0].id,
      id: rows[0].id,
      wgSlug,
      title: clean,
      audience: storedAudience,
      status: 'active',
    }
  } catch (error) {
    rethrow(error)
  }
}

export async function addSourceVersion({
  sourceId,
  wgSlug,
  title,
  body,
  passages,
  actorAccountId,
}) {
  await assertWgManager(actorAccountId, wgSlug)
  return insertSourceVersion({
    sourceId,
    wgSlug,
    title,
    body,
    passages,
    actorAccountId,
  })
}

export async function addServiceSourceVersion({
  sourceId,
  wgSlug,
  title,
  body,
  passages,
  serviceName,
}) {
  assertKnownGroup(wgSlug)
  return insertSourceVersion({
    sourceId,
    wgSlug,
    title,
    body,
    passages,
    serviceName: cleanServiceName(serviceName),
  })
}

async function insertSourceVersion({
  sourceId,
  wgSlug,
  title,
  body,
  passages,
  actorAccountId = null,
  serviceName = null,
}) {
  const clean = cleanTitle(title)
  if (typeof body !== 'string' || body.length > 100000) {
    throw fail(
      400,
      'invalid_body',
      'Body must be text of at most 100000 characters.',
    )
  }
  if (!Array.isArray(passages)) {
    throw fail(400, 'invalid_passages', 'Passages must be a list.')
  }
  const cleanPassages = passages.map(cleanPassage)
  for (const passage of cleanPassages) {
    if (!excerptIsContained(body, passage.excerpt)) {
      throw fail(
        400,
        'citation_mismatch',
        'An excerpt is not contained in the body.',
      )
    }
  }
  const contentHash = createHash('sha256').update(body).digest('hex')
  const pool = requirePool()
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const source = await query(
      client,
      `SELECT wg_slug, status, service_name
         FROM collective_sources WHERE id = $1 FOR UPDATE`,
      [sourceId],
    )
    if (!source.rows[0]) throw fail(404, 'not_found', 'Source not found.')
    if (source.rows[0].wg_slug !== wgSlug) {
      throw fail(400, 'source_mismatch', 'Source is not in this working group.')
    }
    if (source.rows[0].status !== 'active') {
      throw fail(400, 'source_inactive', 'Source is not active.')
    }
    if (serviceName && source.rows[0].service_name !== serviceName) {
      throw fail(403, 'forbidden', 'This source belongs to another owner.')
    }
    const version = await query(
      client,
      `INSERT INTO collective_source_versions(
         source_id, wg_slug, content_hash, title, body, created_by,
         created_by_service
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [sourceId, wgSlug, contentHash, clean, body, actorAccountId, serviceName],
    )
    const stored = []
    for (const passage of cleanPassages) {
      const inserted = await query(
        client,
        `INSERT INTO collective_passages(source_version_id, locator, excerpt)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [version.rows[0].id, passage.locator, passage.excerpt],
      )
      stored.push({
        id: inserted.rows[0].id,
        locator: passage.locator,
        excerpt: passage.excerpt,
      })
    }
    await client.query('COMMIT')
    return {
      sourceVersionId: version.rows[0].id,
      id: version.rows[0].id,
      contentHash,
      passages: stored,
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    if (error?.code === '23505') {
      throw fail(
        409,
        'duplicate_version',
        'This source version already exists.',
      )
    }
    rethrow(error)
  } finally {
    client.release()
  }
}

async function existingCandidate(runner, proposer, idempotencyKey) {
  const column = proposer.serviceName
    ? 'proposer_service'
    : 'proposer_account_id'
  const { rows } = await query(
    runner,
    `SELECT id, state, payload
       FROM collective_candidates
      WHERE ${column} = $1 AND idempotency_key = $2`,
    [proposer.serviceName || proposer.accountId, idempotencyKey],
  )
  return rows[0] || null
}

export async function proposeUpdate({
  wgSlug,
  baseVersionId,
  reportingPeriod,
  claims,
  workItems,
  actorAccountId,
  agentKeyId,
  idempotencyKey,
}) {
  await assertWgManager(actorAccountId, wgSlug)
  return insertCandidate({
    wgSlug,
    baseVersionId,
    reportingPeriod,
    claims,
    workItems,
    proposer: { accountId: actorAccountId },
    agentKeyId,
    idempotencyKey,
  })
}

// A service proposal waits in the same review queue as any other. The
// service has no account, so every working-group reviewer is "another person".
export async function proposeServiceUpdate({
  wgSlug,
  baseVersionId,
  reportingPeriod,
  claims,
  workItems,
  serviceName,
  idempotencyKey,
}) {
  assertKnownGroup(wgSlug)
  return insertCandidate({
    wgSlug,
    baseVersionId,
    reportingPeriod,
    claims,
    workItems,
    proposer: { serviceName: cleanServiceName(serviceName) },
    agentKeyId: null,
    idempotencyKey,
  })
}

async function insertCandidate({
  wgSlug,
  baseVersionId,
  reportingPeriod,
  claims,
  workItems,
  proposer,
  agentKeyId,
  idempotencyKey,
}) {
  const actorAccountId = proposer.accountId || null
  const period = cleanPeriod(reportingPeriod)
  const normalizedClaims = normalizeClaims(claims)
  const normalizedItems = normalizeWorkItems(workItems)
  const key = String(idempotencyKey ?? '').trim() || null
  if (key && key.length > 200) {
    throw fail(400, 'invalid_idempotency_key', 'Idempotency key is too long.')
  }
  const pool = requirePool()
  const found = await resolvePassages(pool, wgSlug, [
    ...normalizedClaims.map((claim) => claim.passageId),
    ...normalizedItems.map((item) => item.passageId),
  ])
  for (const claim of normalizedClaims) {
    claim.passageId = requireResolved(
      found,
      claim.passageId,
      'A claim passage is not an active source in this working group.',
    )
  }
  for (const item of normalizedItems) {
    if (!item.passageId) continue
    item.passageId = requireResolved(
      found,
      item.passageId,
      'A work item passage is not an active source in this working group.',
    )
  }
  // Instruction-like claim text stays inside payload and does not choose a branch.
  const payload = {
    reportingPeriod: period,
    claims: normalizedClaims,
    workItems: normalizedItems,
  }
  if (key) {
    const existing = await existingCandidate(pool, proposer, key)
    if (existing) {
      if (stable(existing.payload) !== stable(payload)) {
        throw fail(
          409,
          'idempotency_conflict',
          'This idempotency key was already used for a different request.',
        )
      }
      return { candidateId: existing.id, state: existing.state }
    }
  }
  const currentId = await latestBriefingId(pool, wgSlug)
  if (!sameId(baseVersionId, currentId)) {
    throw fail(409, 'stale_target', 'The briefing base is no longer current.')
  }
  try {
    const { rows } = await query(
      pool,
      `INSERT INTO collective_candidates(
         wg_slug, base_version_id, proposer_account_id, proposer_service,
         agent_key_id, idempotency_key, payload, state
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'proposed')
       RETURNING id`,
      [
        wgSlug,
        currentId,
        actorAccountId,
        proposer.serviceName || null,
        agentKeyId || null,
        key,
        payload,
      ],
    )
    const candidateId = rows[0].id
    await recordAudit({
      actorId: actorAccountId,
      action: 'collective.candidate_proposed',
      targetType: 'collective_candidate',
      targetId: candidateId,
      agentKeyId: agentKeyId || null,
      after: {
        candidateId,
        wgSlug,
        baseVersionId: currentId,
        proposerAccountId: actorAccountId,
        proposerService: proposer.serviceName || null,
      },
    })
    return { candidateId, state: 'proposed' }
  } catch (error) {
    if (error?.code === '23505' && key) {
      const existing = await existingCandidate(pool, proposer, key)
      if (existing && stable(existing.payload) === stable(payload)) {
        return { candidateId: existing.id, state: existing.state }
      }
      throw fail(
        409,
        'idempotency_conflict',
        'This idempotency key was already used for a different request.',
      )
    }
    rethrow(error)
  }
}

// Maps edited briefing text back onto the generated claims so each published
// claim keeps its citation. Edited paragraphs are matched by position within
// their section; added paragraphs cite the section's first passage.
export function claimsFromBriefing(briefing, payload) {
  const generated = Array.isArray(payload?.claims) ? payload.claims : []
  const fallback = generated[0]?.passageId || null
  const claims = []
  for (const section of briefing.sections || []) {
    const field =
      section.id === 'introduction'
        ? 'priorities'
        : section.id === 'last_session'
          ? 'progress'
          : 'next_steps'
    const items =
      section.id === 'wg_actions'
        ? (section.actions || []).map((a) => ({
            text: `${a.title}. ${a.detail}`,
            cites: a.cites,
            label: `${section.title} (${a.dueLabel})`,
          }))
        : (section.paragraphs || []).map((p) => ({
            text: p.text,
            cites: p.cites,
            label: section.title,
          }))
    const sectionClaims = generated.filter((claim) =>
      String(claim.caveat || '').startsWith(section.title),
    )
    items.forEach((item, index) => {
      const passageId =
        sectionClaims[index]?.passageId ||
        sectionClaims[0]?.passageId ||
        fallback
      if (!passageId) return
      claims.push({
        field,
        text: String(item.text).slice(0, 2000),
        caveat:
          `${item.label}. Sources: ${(item.cites || []).map((n) => `[${n}]`).join('') || 'background'}`.slice(
            0,
            2000,
          ),
        passageId,
      })
    })
  }
  return claims.length ? claims : generated
}

async function loadCandidate(pool, candidateId) {
  const { rows } = await query(
    pool,
    `SELECT id, wg_slug, base_version_id, proposer_account_id, agent_key_id,
            payload, state
       FROM collective_candidates
      WHERE id = $1`,
    [candidateId],
  )
  if (!rows[0]) throw fail(404, 'not_found', 'Candidate not found.')
  return rows[0]
}

export async function reviewCandidate({
  candidateId,
  reviewerAccountId,
  actorAccountId,
  decision,
}) {
  const reviewer = reviewerAccountId || actorAccountId
  if (decision !== 'accept' && decision !== 'reject') {
    throw fail(400, 'invalid_decision', 'Decision must be accept or reject.')
  }
  const pool = requirePool()
  const candidate = await loadCandidate(pool, candidateId)
  await assertWgReviewer(reviewer, candidate.wg_slug)
  const currentId = await latestBriefingId(pool, candidate.wg_slug)
  const decisionError = reviewDecisionError({
    proposerAccountId: candidate.proposer_account_id,
    reviewerAccountId: reviewer,
    baseVersionId: candidate.base_version_id,
    currentVersionId: currentId,
  })
  if (decisionError?.code === 'self_review') {
    throw fail(
      403,
      'self_review',
      'A proposer cannot review their own candidate.',
    )
  }
  if (decisionError?.code === 'stale_target') {
    await query(
      pool,
      `UPDATE collective_candidates
          SET state = 'stale'
        WHERE id = $1 AND state = 'proposed'`,
      [candidateId],
    )
    throw fail(409, 'stale_target', 'The briefing base is no longer current.')
  }
  const next = decision === 'accept' ? 'accepted' : 'rejected'
  try {
    const { rows } = await query(
      pool,
      `UPDATE collective_candidates
          SET state = $2, reviewed_by = $3, reviewed_at = now()
        WHERE id = $1 AND state = 'proposed'
        RETURNING id, state`,
      [candidateId, next, reviewer],
    )
    if (!rows[0]) {
      throw fail(409, 'invalid_state', 'This candidate is no longer proposed.')
    }
    return { candidateId: rows[0].id, state: rows[0].state }
  } catch (error) {
    rethrow(error)
  }
}

export async function applyCandidate({ candidateId, actorAccountId }) {
  const pool = requirePool()
  const candidate = await loadCandidate(pool, candidateId)
  await assertWgReviewer(actorAccountId, candidate.wg_slug)
  if (sameId(actorAccountId, candidate.proposer_account_id)) {
    throw fail(
      403,
      'self_apply',
      'A proposer cannot apply their own candidate.',
    )
  }
  if (candidate.state === 'applied') {
    throw fail(409, 'already_applied', 'This candidate is already applied.')
  }
  if (candidate.state !== 'accepted') {
    throw fail(
      409,
      'not_accepted',
      'Only an accepted candidate can be applied.',
    )
  }
  const client = await pool.connect()
  let staleCommitted = false
  try {
    await client.query('BEGIN')
    // One briefing version number per working group at a time.
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtext('collective_briefing'), hashtext($1))`,
      [candidate.wg_slug],
    )
    const locked = await query(
      client,
      `SELECT id, wg_slug, base_version_id, proposer_account_id, agent_key_id,
              payload, state
         FROM collective_candidates
        WHERE id = $1
        FOR UPDATE`,
      [candidateId],
    )
    const current = locked.rows[0]
    if (!current || current.state === 'applied') {
      throw fail(409, 'already_applied', 'This candidate is already applied.')
    }
    if (current.state !== 'accepted') {
      throw fail(
        409,
        'not_accepted',
        'Only an accepted candidate can be applied.',
      )
    }
    const latestId = await latestBriefingId(client, current.wg_slug)
    if (!sameId(current.base_version_id, latestId)) {
      await query(
        client,
        `UPDATE collective_candidates
            SET state = 'stale'
          WHERE id = $1 AND state = 'accepted'`,
        [candidateId],
      )
      await client.query('COMMIT')
      staleCommitted = true
      throw fail(409, 'stale_target', 'The briefing base is no longer current.')
    }
    // A structured briefing that a reviewer edited is published as edited.
    const editedBriefing =
      (
        await query(
          client,
          `SELECT draft_briefing FROM collective_candidates WHERE id = $1`,
          [candidateId],
        )
      ).rows[0]?.draft_briefing || null
    const inserted = await query(
      client,
      `INSERT INTO collective_briefings(
         wg_slug, version_number, reporting_period, candidate_id, created_by,
         briefing
       ) VALUES (
         $1,
         (SELECT COALESCE(MAX(version_number), 0) + 1
            FROM collective_briefings
           WHERE wg_slug = $1),
         $2, $3, $4, $5
       )
       RETURNING id, version_number`,
      [
        current.wg_slug,
        current.payload.reportingPeriod,
        candidateId,
        actorAccountId,
        editedBriefing || current.payload?.briefing
          ? JSON.stringify(editedBriefing || current.payload.briefing)
          : null,
      ],
    )
    const briefingId = inserted.rows[0].id
    const versionNumber = inserted.rows[0].version_number
    const payloadClaims = editedBriefing
      ? claimsFromBriefing(editedBriefing, current.payload)
      : Array.isArray(current.payload?.claims)
        ? current.payload.claims
        : []
    for (let index = 0; index < payloadClaims.length; index += 1) {
      const claim = payloadClaims[index]
      await query(
        client,
        `INSERT INTO collective_claims(
           briefing_id, field, claim_text, passage_id, caveat, position
         ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          briefingId,
          claim.field,
          claim.text,
          claim.passageId,
          claim.caveat,
          index,
        ],
      )
    }
    const payloadItems = Array.isArray(current.payload?.workItems)
      ? current.payload.workItems
      : []
    for (const item of payloadItems) {
      await query(
        client,
        `INSERT INTO collective_work_items(
           wg_slug, title, status, passage_id, briefing_id
         ) VALUES ($1, $2, $3, $4, $5)`,
        [current.wg_slug, item.title, item.status, item.passageId, briefingId],
      )
    }
    await query(
      client,
      `UPDATE collective_candidates
          SET state = 'applied', applied_briefing_id = $2
        WHERE id = $1`,
      [candidateId, briefingId],
    )
    await client.query('COMMIT')
    await recordAudit({
      actorId: actorAccountId,
      action: 'collective.briefing_applied',
      targetType: 'collective_briefing',
      targetId: briefingId,
      agentKeyId: current.agent_key_id,
      after: {
        candidateId,
        briefingId,
        versionNumber,
        wgSlug: current.wg_slug,
      },
    })
    return { candidateId, briefingId, versionNumber }
  } catch (error) {
    if (!staleCommitted) await client.query('ROLLBACK').catch(() => {})
    rethrow(error)
  } finally {
    client.release()
  }
}

function emptyGroups() {
  return {
    priorities: [],
    progress: [],
    blockers: [],
    next_steps: [],
    nextSteps: [],
  }
}

export async function getBriefing({ wgSlug, accountId, actorAccountId }) {
  assertKnownGroup(wgSlug)
  const account = accountId || actorAccountId || null
  const manager = await isManager(account, wgSlug)
  const reviewer = manager || (await isReviewer(account, wgSlug))
  const pool = requirePool()
  const { rows } = await query(
    pool,
    `SELECT id, version_number, reporting_period, created_at, briefing
       FROM collective_briefings
      WHERE wg_slug = $1
      ORDER BY version_number DESC
      LIMIT 1`,
    [wgSlug],
  )
  const briefing = rows[0]
  if (!briefing) {
    return {
      wgSlug,
      id: null,
      version: null,
      reportingPeriod: null,
      createdAt: null,
      claims: [],
      ...emptyGroups(),
      limitation: NO_BRIEFING,
      canPropose: manager,
      canReview: reviewer,
      briefing: null,
    }
  }
  const claimRows = await query(
    pool,
    `SELECT c.field, c.claim_text, c.caveat, c.position,
            p.id AS passage_id, p.locator, p.excerpt, p.source_version_id,
            s.audience
       FROM collective_claims c
       JOIN collective_passages p ON p.id = c.passage_id
       JOIN collective_source_versions v ON v.id = p.source_version_id
       JOIN collective_sources s ON s.id = v.source_id
      WHERE c.briefing_id = $1
      ORDER BY c.position ASC, c.id ASC`,
    [briefing.id],
  )
  let omitted = false
  const claims = []
  for (const row of claimRows.rows) {
    const hidden =
      (row.audience === 'wg' && !manager) ||
      (row.audience === 'public' && !account)
    if (hidden) {
      omitted = true
      continue
    }
    claims.push({
      field: row.field,
      text: row.claim_text,
      caveat: row.caveat,
      citation: {
        passageId: row.passage_id,
        sourceVersionId: row.source_version_id,
        locator: row.locator,
        excerpt: row.excerpt,
      },
    })
  }
  const groups = emptyGroups()
  for (const claim of claims) {
    groups[claim.field].push(claim)
    if (claim.field === 'next_steps') groups.nextSteps.push(claim)
  }
  return {
    wgSlug,
    id: briefing.id,
    version: briefing.version_number,
    reportingPeriod: briefing.reporting_period,
    createdAt: iso(briefing.created_at),
    claims,
    ...groups,
    limitation: omitted ? OUT_OF_SCOPE : null,
    canPropose: manager,
    canReview: reviewer,
    briefing: briefing.briefing || null,
  }
}

export async function listUpdates({
  wgSlug,
  accountId,
  actorAccountId,
  limit,
}) {
  assertKnownGroup(wgSlug)
  void accountId
  void actorAccountId
  const requested = limit == null || limit === '' ? 20 : Number(limit)
  const safeLimit = Math.min(
    Math.max(Number.isFinite(requested) ? Math.trunc(requested) : 20, 1),
    50,
  )
  const pool = requirePool()
  const { rows } = await query(
    pool,
    `SELECT id, version_number, reporting_period, created_at
       FROM collective_briefings
      WHERE wg_slug = $1
      ORDER BY version_number DESC
      LIMIT $2`,
    [wgSlug, safeLimit],
  )
  return {
    updates: rows.map((row) => ({
      id: row.id,
      versionNumber: row.version_number,
      reportingPeriod: row.reporting_period,
      createdAt: iso(row.created_at),
    })),
  }
}

export async function listCandidates({ wgSlug, accountId, actorAccountId }) {
  const account = accountId || actorAccountId
  await assertWgReviewer(account, wgSlug)
  const pool = requirePool()
  const { rows } = await query(
    pool,
    `SELECT id, state, proposer_account_id, proposer_service, payload, created_at,
            draft_briefing, draft_revision, draft_edited_at, submitted_by_agent
       FROM collective_candidates
      WHERE wg_slug = $1 AND state IN ('proposed', 'accepted')
      ORDER BY created_at DESC
      LIMIT 20`,
    [wgSlug],
  )
  return {
    candidates: rows.map((row) => {
      const ownProposal = sameId(row.proposer_account_id, account)
      const claims = Array.isArray(row.payload?.claims)
        ? row.payload.claims
        : []
      return {
        id: row.id,
        state: row.state,
        reportingPeriod: row.payload?.reportingPeriod || null,
        createdAt: iso(row.created_at),
        ownProposal,
        proposedBy: row.proposer_service ? 'service' : 'member',
        proposerService: row.proposer_service || null,
        submittedByAgent: row.submitted_by_agent || null,
        structured: row.payload?.format === 'wg-negotiation-briefing-v2',
        briefing: row.draft_briefing || row.payload?.briefing || null,
        edited: Boolean(row.draft_briefing),
        editRevision: row.draft_revision || 0,
        canEdit:
          row.state === 'proposed' &&
          row.payload?.format === 'wg-negotiation-briefing-v2',
        canReview: row.state === 'proposed' && !ownProposal,
        canApply: row.state === 'accepted' && !ownProposal,
        claims: claims.map((claim) => ({
          field: claim.field,
          text: claim.text,
          caveat: claim.caveat,
        })),
      }
    }),
  }
}
