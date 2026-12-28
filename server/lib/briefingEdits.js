// Reviewer edits of a proposed structured briefing.
//
// A WG contact, lead or Hub admin can edit the briefing section by section
// while it is proposed, save the edit as a draft, preview it and then accept.
// The generated payload is never changed. Each save adds a row to
// collective_candidate_edits with the editor and the sections changed.
// Citations (the numbered sources) are kept: an edit can change text, action
// wording and deadlines, but not the source list.
import { getPool } from './db.js'
import { recordAudit } from './audit.js'
import { assertWgReviewer } from './collectiveBrain.js'

export const BRIEFING_FORMAT = 'wg-negotiation-briefing-v2'
const SECTION_IDS = [
  'introduction',
  'last_session',
  'next_session',
  'wg_actions',
]
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i
const MAX_TEXT = 4000

function fail(status, code, message) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function cleanText(value, label) {
  const text = String(value ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
  if (!text) throw fail(400, 'invalid_edit', `${label} cannot be empty.`)
  if (text.length > MAX_TEXT)
    throw fail(400, 'invalid_edit', `${label} is too long.`)
  if (EMAIL.test(text))
    throw fail(
      400,
      'personal_data',
      `${label} cannot contain an email address.`,
    )
  return text
}

function cleanCites(cites, sourceCount) {
  if (!Array.isArray(cites)) return []
  return [...new Set(cites.map(Number))]
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= sourceCount)
    .sort((a, b) => a - b)
}

function cleanDue(value) {
  if (value == null || value === '') return null
  const due = String(value).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due))
    throw fail(400, 'invalid_edit', 'A deadline must be a date (YYYY-MM-DD).')
  return due
}

function dueLabel(due) {
  if (!due) return 'No fixed deadline'
  return new Date(`${due}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

const OUTCOME_STATUS_LABELS = {
  adopted: 'Adopted',
  draft: 'Draft',
  deferred: 'Deferred',
  no_agreement: 'No agreement',
}

function cleanOutcomes(original, edited) {
  if (edited.outcomes === undefined) return original.outcomes
  if (!Array.isArray(edited.outcomes))
    throw fail(400, 'invalid_edit', 'Outcome chips must be a list.')
  if (edited.outcomes.length > 8)
    throw fail(400, 'invalid_edit', 'Keep at most 8 outcome chips.')
  const sourceCount = (original.sources || []).length
  return edited.outcomes.map((outcome) => {
    const status = String(outcome?.status || '')
    if (!Object.hasOwn(OUTCOME_STATUS_LABELS, status))
      throw fail(
        400,
        'invalid_edit',
        'An outcome status must be adopted, draft, deferred or no_agreement.',
      )
    const label = cleanText(outcome?.label, 'An outcome label')
    if (label.length > 120)
      throw fail(400, 'invalid_edit', 'An outcome label is too long.')
    return {
      label,
      status,
      statusLabel: OUTCOME_STATUS_LABELS[status],
      cites: cleanCites(outcome?.cites, sourceCount),
    }
  })
}

/** Validates an edited briefing against the generated one. */
export function normalizeEditedBriefing(original, edited) {
  if (!original || original.format !== BRIEFING_FORMAT)
    throw fail(
      409,
      'not_structured',
      'This proposal is not a structured briefing.',
    )
  if (!edited || typeof edited !== 'object' || !Array.isArray(edited.sections))
    throw fail(
      400,
      'invalid_edit',
      'The edited briefing is missing its sections.',
    )
  const sourceCount = (original.sources || []).length
  const byId = new Map(edited.sections.map((s) => [s?.id, s]))
  const sections = original.sections.map((base) => {
    const input = byId.get(base.id)
    if (!input)
      throw fail(400, 'invalid_edit', `Section ${base.id} is missing.`)
    if (base.id === 'wg_actions') {
      const actions = Array.isArray(input.actions) ? input.actions : []
      if (!actions.length || actions.length > 15)
        throw fail(400, 'invalid_edit', 'Keep between 1 and 15 actions.')
      return {
        ...base,
        actions: actions.map((action) => {
          const due = cleanDue(action?.due)
          // Owner is optional. Keep it absent for older briefings that never had one.
          const owner =
            action?.owner == null || String(action.owner).trim() === ''
              ? null
              : cleanText(action.owner, 'An action owner')
          if (owner && owner.length > 80)
            throw fail(400, 'invalid_edit', 'An action owner is too long.')
          return {
            ...(owner ? { owner } : {}),
            title: cleanText(action?.title, 'An action title'),
            detail: cleanText(action?.detail, 'An action description'),
            due,
            dueLabel: due
              ? dueLabel(due)
              : action?.dueLabel || 'No fixed deadline',
            cites: cleanCites(action?.cites, sourceCount),
          }
        }),
      }
    }
    const paragraphs = Array.isArray(input.paragraphs) ? input.paragraphs : []
    if (!paragraphs.length || paragraphs.length > 20)
      throw fail(
        400,
        'invalid_edit',
        'Keep between 1 and 20 paragraphs per section.',
      )
    return {
      ...base,
      paragraphs: paragraphs.map((p) => ({
        text: cleanText(p?.text, 'A paragraph'),
        cites: cleanCites(p?.cites, sourceCount),
      })),
    }
  })
  for (const id of SECTION_IDS)
    if (!sections.some((s) => s.id === id))
      throw fail(400, 'invalid_edit', `Section ${id} is missing.`)
  const outcomes = cleanOutcomes(original, edited)
  const next = { ...original, sections, sources: original.sources }
  if (outcomes && outcomes.length) next.outcomes = outcomes
  else delete next.outcomes
  return next
}

export function changedSections(before, after) {
  const changed = []
  for (const section of after.sections) {
    const prev = before.sections.find((s) => s.id === section.id)
    // Citation order does not count as a change (edits store cites sorted).
    const sorted = (items) =>
      (items || []).map((item) => ({
        ...item,
        cites: [...(item.cites || [])].map(Number).sort((a, b) => a - b),
      }))
    const pick = (s) =>
      JSON.stringify({ p: sorted(s?.paragraphs), a: sorted(s?.actions) })
    if (pick(prev) !== pick(section)) changed.push(section.id)
  }
  const chips = (b) =>
    JSON.stringify(
      (b.outcomes || []).map((o) => [o.label, o.status, [...(o.cites || [])]]),
    )
  if (chips(before) !== chips(after)) changed.push('outcomes')
  return changed
}

async function loadCandidate(pool, candidateId) {
  let rows
  try {
    ;({ rows } = await pool.query(
      `SELECT c.id, c.wg_slug, c.state, c.payload, c.draft_briefing,
              c.draft_revision, c.draft_edited_at, c.proposer_account_id,
              a.name AS editor_name
         FROM collective_candidates c
         LEFT JOIN hub_accounts a ON a.id = c.draft_edited_by
        WHERE c.id = $1`,
      [candidateId],
    ))
  } catch (error) {
    if (error?.code === '22P02') throw fail(400, 'invalid_id', 'Invalid id.')
    throw error
  }
  if (!rows[0]) throw fail(404, 'not_found', 'Candidate not found.')
  return rows[0]
}

function currentBriefing(row) {
  return row.draft_briefing || row.payload?.briefing || null
}

async function history(pool, candidateId) {
  const { rows } = await pool.query(
    `SELECT e.revision, e.changed_sections, e.created_at, a.name AS editor_name
       FROM collective_candidate_edits e
       LEFT JOIN hub_accounts a ON a.id = e.editor_account_id
      WHERE e.candidate_id = $1
      ORDER BY e.revision DESC
      LIMIT 20`,
    [candidateId],
  )
  return rows.map((row) => ({
    revision: row.revision,
    changedSections: row.changed_sections,
    editedAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : row.created_at,
    editorName: row.editor_name || 'Former reviewer',
  }))
}

export async function getBriefingDraft({ candidateId, actorAccountId }) {
  const pool = getPool()
  const row = await loadCandidate(pool, candidateId)
  await assertWgReviewer(actorAccountId, row.wg_slug)
  const original = row.payload?.briefing || null
  return {
    candidateId: row.id,
    wgSlug: row.wg_slug,
    state: row.state,
    structured: Boolean(original),
    revision: row.draft_revision,
    edited: Boolean(row.draft_briefing),
    briefing: currentBriefing(row),
    original,
    history: original ? await history(pool, row.id) : [],
    canEdit: row.state === 'proposed' && Boolean(original),
  }
}

export async function saveBriefingDraft({
  candidateId,
  actorAccountId,
  briefing,
  expectedRevision,
}) {
  const pool = getPool()
  const row = await loadCandidate(pool, candidateId)
  await assertWgReviewer(actorAccountId, row.wg_slug)
  if (row.state !== 'proposed')
    throw fail(
      409,
      'invalid_state',
      'Only a proposal waiting for review can be edited.',
    )
  const original = row.payload?.briefing
  if (!original)
    throw fail(
      409,
      'not_structured',
      'This proposal is not a structured briefing.',
    )
  if (
    expectedRevision != null &&
    Number(expectedRevision) !== Number(row.draft_revision)
  )
    throw fail(
      409,
      'edit_conflict',
      'Someone else saved an edit. Reload to see the latest version.',
    )
  const before = currentBriefing(row)
  const next = normalizeEditedBriefing(original, briefing)
  const changed = changedSections(before, next)
  const revision = Number(row.draft_revision) + 1
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const updated = await client.query(
      `UPDATE collective_candidates
          SET draft_briefing = $2, draft_revision = $3,
              draft_edited_by = $4, draft_edited_at = now()
        WHERE id = $1 AND state = 'proposed' AND draft_revision = $5`,
      [
        candidateId,
        JSON.stringify(next),
        revision,
        actorAccountId,
        row.draft_revision,
      ],
    )
    if (!updated.rowCount)
      throw fail(409, 'edit_conflict', 'The proposal changed while editing.')
    await client.query(
      `INSERT INTO collective_candidate_edits(
         candidate_id, revision, editor_account_id, briefing, changed_sections
       ) VALUES ($1, $2, $3, $4, $5)`,
      [candidateId, revision, actorAccountId, JSON.stringify(next), changed],
    )
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
  await recordAudit({
    actorId: actorAccountId,
    action: 'collective.briefing_edited',
    targetType: 'collective_candidate',
    targetId: candidateId,
    after: { candidateId, revision, changedSections: changed },
  }).catch(() => {})
  return getBriefingDraft({ candidateId, actorAccountId })
}

/** Restores the generated text as a new revision (history is kept). */
export async function resetBriefingDraft({ candidateId, actorAccountId }) {
  const pool = getPool()
  const row = await loadCandidate(pool, candidateId)
  await assertWgReviewer(actorAccountId, row.wg_slug)
  if (row.state !== 'proposed')
    throw fail(
      409,
      'invalid_state',
      'Only a proposal waiting for review can be edited.',
    )
  if (!row.payload?.briefing)
    throw fail(
      409,
      'not_structured',
      'This proposal is not a structured briefing.',
    )
  return saveBriefingDraft({
    candidateId,
    actorAccountId,
    briefing: row.payload.briefing,
  })
}
