import { randomUUID } from 'node:crypto'
// Stores an agent-written WG negotiation briefing as a review candidate.
//
// - Validates strictly (submissionSchema.js).
// - Dedupe: the same WG + period + identical content returns the existing
//   candidate instead of creating another.
// - Supersede: older pending agent proposals for the same WG + period become
//   stale, unless a reviewer has already edited them (then 409, so edits are
//   never thrown away). Accepted proposals are never touched.
// - Silent: no notifications or emails are sent.
import { createHash } from 'node:crypto'
import { getPool } from '../db.js'
import {
  addServiceSourceVersion,
  proposeServiceUpdate,
  registerServiceSource,
} from '../collectiveBrain.js'
import { recordAudit } from '../audit.js'
import { BRIEFING_FORMAT, briefingText } from './compose.js'
import { validateBriefingSubmission } from './submissionSchema.js'

export const AGENT_BRIEFING_SERVICE = 'wg-briefing-agent'

function fail(status, code, message, extra = {}) {
  return Object.assign(new Error(message), { status, code, ...extra })
}

function contentHash(briefing) {
  const stable = {
    title: briefing.title,
    sections: briefing.sections,
    sources: briefing.sources,
    // Outcome chips are part of the content, so a chips-only change is a new
    // submission rather than a duplicate. Action owners sit in sections.
    outcomes: briefing.outcomes || [],
  }
  return createHash('sha256').update(JSON.stringify(stable)).digest('hex')
}

async function sourceFor(pool, wgSlug) {
  const { rows } = await pool.query(
    `SELECT id FROM collective_sources
      WHERE wg_slug = $1 AND service_name = $2 AND status = 'active'
      ORDER BY created_at LIMIT 1`,
    [wgSlug, AGENT_BRIEFING_SERVICE],
  )
  if (rows[0]) return rows[0].id
  const created = await registerServiceSource({
    wgSlug,
    title: 'Agent-submitted negotiations briefings',
    audience: 'public',
    serviceName: AGENT_BRIEFING_SERVICE,
  })
  return created.sourceId
}

async function latestBriefingId(pool, wgSlug) {
  const { rows } = await pool.query(
    `SELECT id FROM collective_briefings WHERE wg_slug = $1
      ORDER BY version_number DESC LIMIT 1`,
    [wgSlug],
  )
  return rows[0]?.id || null
}

export async function submitAgentBriefing({ submission, token }) {
  const checked = validateBriefingSubmission(submission)
  if (!checked.ok)
    throw fail(
      400,
      'invalid_briefing',
      'The briefing did not pass validation.',
      {
        errors: checked.errors,
      },
    )
  const { wgSlug, period, briefing } = checked
  const warnings = checked.warnings || []
  if (token.wg_slugs?.length && !token.wg_slugs.includes(wgSlug))
    throw fail(
      403,
      'wg_not_allowed',
      `This token cannot submit briefings for ${wgSlug}.`,
    )

  const pool = getPool()
  const hash = contentHash(briefing)
  const lock = await pool.connect()
  try {
    await lock.query('BEGIN')
    await lock.query(
      `SELECT pg_advisory_xact_lock(hashtext('wg_briefing_submit'), hashtext($1))`,
      [`${wgSlug}:${period}`],
    )

    const same = await lock.query(
      `SELECT id, state FROM collective_candidates
        WHERE wg_slug = $1 AND submission_period = $2 AND submission_hash = $3
          AND submitted_by_agent IS NOT NULL
          AND state IN ('proposed', 'accepted', 'applied')
        ORDER BY created_at DESC LIMIT 1`,
      [wgSlug, period, hash],
    )
    if (same.rows[0]) {
      await lock.query('COMMIT')
      return {
        candidateId: same.rows[0].id,
        state: same.rows[0].state,
        duplicate: true,
        superseded: [],
        notified: 0,
        warnings,
      }
    }

    const edited = await lock.query(
      `SELECT id, draft_revision FROM collective_candidates
        WHERE wg_slug = $1 AND submission_period = $2
          AND submitted_by_agent IS NOT NULL
          AND state = 'proposed' AND draft_revision > 0`,
      [wgSlug, period],
    )
    if (edited.rows[0])
      throw fail(
        409,
        'edited_draft_pending',
        'A reviewer has edited the pending proposal for this working group and period. Ask the reviewers before replacing it.',
        { candidateId: edited.rows[0].id },
      )

    // Unique per attempt: the same text may be resubmitted after a rejection or withdrawal.
    const attempt = `Submission ${period} ${hash.slice(0, 16)} ${randomUUID()}`
    const body = `${briefingText(briefing)}\n\n${attempt}`
    const paragraphs = []
    for (const section of briefing.sections) {
      for (const p of section.paragraphs || []) paragraphs.push(p.text)
      for (const a of section.actions || [])
        paragraphs.push(`${a.title}. ${a.detail}`)
    }
    const sourceId = await sourceFor(pool, wgSlug)
    const version = await addServiceSourceVersion({
      sourceId,
      wgSlug,
      title: `${briefing.title} (${period})`.slice(0, 200),
      body,
      passages: [
        ...paragraphs.map((text, i) => ({
          locator: `p${i + 1}`,
          excerpt: text,
        })),
        {
          locator: 'submission',
          excerpt: attempt,
        },
      ],
      serviceName: AGENT_BRIEFING_SERVICE,
    })
    const passageFor = new Map(version.passages.map((p) => [p.excerpt, p.id]))
    const claims = []
    for (const section of briefing.sections) {
      const field =
        section.id === 'introduction'
          ? 'priorities'
          : section.id === 'last_session'
            ? 'progress'
            : 'next_steps'
      for (const p of section.paragraphs || [])
        claims.push({
          field,
          text: p.text.slice(0, 2000),
          caveat: `${section.title}. Sources: ${p.cites.map((n) => `[${n}]`).join('')}`,
          passageId: passageFor.get(p.text),
        })
      for (const a of section.actions || []) {
        const text = `${a.title}. ${a.detail}`
        claims.push({
          field: 'next_steps',
          text: text.slice(0, 2000),
          caveat: `${section.title} (${a.dueLabel}). Sources: ${a.cites.map((n) => `[${n}]`).join('')}`,
          passageId: passageFor.get(text),
        })
      }
    }
    const proposal = await proposeServiceUpdate({
      wgSlug,
      baseVersionId: await latestBriefingId(pool, wgSlug),
      reportingPeriod: `Negotiations briefing, ${period.replace('/', ' to ')}`,
      claims: claims.slice(0, 20),
      serviceName: AGENT_BRIEFING_SERVICE,
      idempotencyKey: `${BRIEFING_FORMAT}:agent:${wgSlug}:${period}:${hash}:${randomUUID()}`,
    })
    const stored = {
      ...briefing,
      submittedBy: { agent: token.agent_name },
    }
    await lock.query(
      `UPDATE collective_candidates
          SET payload = payload || jsonb_build_object('format', $2::text, 'briefing', $3::jsonb),
              submitted_by_agent = $4, briefing_agent_token_id = $5,
              submission_period = $6, submission_hash = $7
        WHERE id = $1`,
      [
        proposal.candidateId,
        BRIEFING_FORMAT,
        JSON.stringify(stored),
        token.agent_name,
        token.id,
        period,
        hash,
      ],
    )
    const superseded = await lock.query(
      `UPDATE collective_candidates
          SET state = 'stale', superseded_by = $4,
              withdrawn_reason = 'superseded by a newer agent submission'
        WHERE wg_slug = $1 AND submission_period = $2
          AND submitted_by_agent IS NOT NULL
          AND state = 'proposed' AND draft_revision = 0
          AND id <> $3
        RETURNING id`,
      [wgSlug, period, proposal.candidateId, proposal.candidateId],
    )
    await lock.query('COMMIT')
    await recordAudit({
      action: 'collective.agent_briefing_submitted',
      targetType: 'collective_candidate',
      targetId: proposal.candidateId,
      after: {
        candidateId: proposal.candidateId,
        wgSlug,
        period,
        agent: token.agent_name,
        superseded: superseded.rows.map((r) => r.id),
      },
    }).catch(() => {})
    return {
      candidateId: proposal.candidateId,
      state: 'proposed',
      duplicate: false,
      superseded: superseded.rows.map((r) => r.id),
      notified: 0,
      warnings,
    }
  } catch (error) {
    await lock.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    lock.release()
  }
}

export async function agentSubmissionStatus({ candidateId, token }) {
  let rows
  try {
    ;({ rows } = await getPool().query(
      `SELECT id, wg_slug, state, submission_period, submitted_by_agent,
              draft_revision, superseded_by, withdrawn_reason, created_at, reviewed_at
         FROM collective_candidates
        WHERE id = $1 AND submitted_by_agent IS NOT NULL`,
      [candidateId],
    ))
  } catch (error) {
    if (error?.code === '22P02') throw fail(400, 'invalid_id', 'Invalid id.')
    throw error
  }
  const row = rows[0]
  if (!row) throw fail(404, 'not_found', 'Submission not found.')
  if (token.wg_slugs?.length && !token.wg_slugs.includes(row.wg_slug))
    throw fail(403, 'wg_not_allowed', 'This token cannot read this submission.')
  return {
    candidateId: row.id,
    wgSlug: row.wg_slug,
    period: row.submission_period,
    state: row.state,
    submittedBy: row.submitted_by_agent,
    reviewerEdited: row.draft_revision > 0,
    supersededBy: row.superseded_by,
    withdrawnReason: row.withdrawn_reason,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
  }
}
