// YOUNGO 2027 consultation service. Every permission is checked here, on the
// server. Attribution goes through shared/youngo2027.js attribution().
import { getPool } from './db.js'
import { recordAudit } from './audit.js'
import { buildXlsx } from './xlsxWriter.js'
import {
  CONSULT_ROLES,
  EXPORT_COLUMNS,
  GOAL_AREAS,
  GOAL_AREA_KEYS,
  PHASES,
  QUESTIONS,
  QUESTION_KEYS,
  REGIONS,
  WORKING_GROUPS,
  YOUNGO_2027_SLUG,
  answerIsEmpty,
  attribution,
  canSeeConsultation,
  consultationCallEndsAt,
  formatAnswer,
  goalAreaTitle,
  hubRoleTags,
  initialStatus,
  isOpenForInput,
  isPublicWorkplanUrl,
  nextModerationStatus,
  shouldAutoHide,
  tallyAnswers,
  toCsv,
  validateAnswers,
  validateCall,
  validateCallPoint,
  validateComment,
  validateProposal,
  validateTags,
} from '../../shared/youngo2027.js'
import {
  DEMO_CALL_POINTS,
  DEMO_PROPOSALS,
  DEMO_RESPONSES,
} from './youngo2027Demo.js'

function fail(status, code, message, fields) {
  const error = new Error(message)
  error.status = status
  error.code = code
  error.fields = fields
  return error
}

function requirePool() {
  const pool = getPool()
  if (!pool)
    throw fail(
      503,
      'unavailable',
      'YOUNGO 2027 needs the Hub database. Run with DATABASE_URL set.',
    )
  return pool
}

export function previewForcedByEnv(env = process.env) {
  return String(env.YOUNGO2027_PREVIEW || '') === '1'
}

function cycleView(row) {
  if (!row) return null
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    phase: row.phase,
    previewMode: Boolean(row.preview_mode) || previewForcedByEnv(),
    previewStored: Boolean(row.preview_mode),
    previewForced: previewForcedByEnv(),
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    councilDraftDue: row.council_draft_due,
    decisionDue: row.decision_due,
    publicationDue: row.publication_due_iso,
    publishedAt: row.published_at,
    workplanUrl: row.workplan_url,
    recordUrl: row.record_url,
  }
}

export function publicConsultationCycle(cycle) {
  const {
    phase,
    opensAt,
    closesAt,
    councilDraftDue,
    decisionDue,
    publicationDue,
    publishedAt,
    workplanUrl,
  } = cycle
  const published =
    isPublicWorkplanUrl(workplanUrl) &&
    (phase === 'published' || (phase === 'archived' && Boolean(publishedAt)))
  return {
    phase,
    opensAt,
    closesAt,
    councilDraftDue,
    decisionDue,
    publicationDue,
    publishedAt: published ? publishedAt : null,
    workplanUrl: published ? workplanUrl : '',
  }
}

export async function getPublicConsultation() {
  return { cycle: publicConsultationCycle(await loadCycle()) }
}

export async function loadCycle(client = requirePool()) {
  const { rows } = await client.query(
    'SELECT *, publication_due::text AS publication_due_iso FROM consult_cycles WHERE slug = $1',
    [YOUNGO_2027_SLUG],
  )
  if (!rows[0])
    throw fail(404, 'not_found', 'The YOUNGO 2027 cycle is not set up yet.')
  return cycleView(rows[0])
}

/**
 * Pure: may this account take part? Suspended, ended, and service principals
 * cannot. Writing also requires a verified member, checked in deriveContext,
 * matching the membership course lock on the Hub page.
 */
export function canParticipate(account) {
  if (!account?.id) return false
  if (account.principalType === 'service') return false
  if (account.hubAccessStatus === 'suspended') return false
  if (['expired', 'terminated'].includes(account.membershipStatus)) return false
  return true
}

/** Pure: who may do what, from the account, cycle and per-cycle roles. */
export function deriveContext(account, cycle, roles = []) {
  const isAdmin = account?.role === 'admin'
  const has = (role) => isAdmin || roles.includes(role)
  const previewAccess =
    isAdmin || roles.length > 0 || Boolean(account?.isMandateHolder)
  // Admins always reach the page so they can prepare it before launch.
  const canSee = canSeeConsultation(cycle, { previewAccess }) || isAdmin
  const open = isOpenForInput(cycle, { previewAccess })
  const preview = cycle?.phase === 'draft' && open
  return {
    roles,
    isAdmin,
    canManage: isAdmin,
    canExport: has('council'),
    canModerate: has('moderator'),
    canFacilitate: has('facilitator'),
    previewAccess,
    preview,
    canSee,
    open,
    canWrite:
      open &&
      (isAdmin ||
        roles.length > 0 ||
        (canParticipate(account) && account?.isVerified === true)),
    mandateHolder: ['focal_point', 'wg_contact'].includes(account?.role),
  }
}

async function rolesFor(client, cycleId, accountId) {
  const { rows } = await client.query(
    'SELECT role FROM consult_roles WHERE cycle_id = $1 AND account_id = $2',
    [cycleId, accountId],
  )
  return rows.map((row) => row.role)
}

export async function contextFor(account, client = requirePool()) {
  const cycle = await loadCycle(client)
  const roles = await rolesFor(client, cycle.id, account.id)
  return { cycle, ...deriveContext(account, cycle, roles) }
}

function assertSee(ctx) {
  if (!ctx.canSee)
    throw fail(403, 'not_open', 'YOUNGO 2027 input has not opened yet.')
}

function assertWrite(ctx) {
  assertSee(ctx)
  if (!ctx.canWrite)
    throw fail(
      409,
      'closed',
      ctx.open
        ? 'This account cannot submit input. Contact contact@youngohub.org.'
        : 'Input is closed for this phase. The page is read-only.',
    )
}

function rowAttribution(row, audience) {
  return attribution(
    {
      tags: row.tags_json || {},
      showName: row.show_name,
      isMinor: row.is_minor,
      displayName: row.display_name,
    },
    { audience },
  )
}

// ----- Participant tags and the form -------------------------------------

function prefillTags(account) {
  return {
    organization: account.organizationName || '',
    wgs: [],
    region: REGIONS.includes(account.region) ? account.region : '',
    mapa: false,
    showName: false,
    under18: account.under18 ? true : null,
    lockedUnder18: Boolean(account.under18),
  }
}

async function loadParticipant(client, cycleId, accountId) {
  const { rows } = await client.query(
    'SELECT * FROM consult_participants WHERE cycle_id = $1 AND account_id = $2',
    [cycleId, accountId],
  )
  return rows[0] || null
}

function participantTags(row) {
  return {
    organization: row.organization,
    wgs: row.wgs || [],
    region: row.region,
    mapa: row.mapa,
    roles: row.roles || [],
  }
}

export async function getOverview(account) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  const base = {
    cycle: ctx.cycle,
    access: publicContext(ctx),
    goalAreas: GOAL_AREAS,
    questions: QUESTIONS,
  }
  if (!ctx.canSee) return { ...base, calls: [], participant: null }
  const participant = await loadParticipant(pool, ctx.cycle.id, account.id)
  const { rows: answers } = await pool.query(
    `SELECT question_key, value_json FROM consult_inputs
      WHERE cycle_id = $1 AND author_account_id = $2 AND kind = 'form_answer'`,
    [ctx.cycle.id, account.id],
  )
  const tally = await loadTally(pool, ctx.cycle.id)
  return {
    ...base,
    participant: participant
      ? {
          tags: {
            ...participantTags(participant),
            showName: participant.show_name,
            under18: participant.is_minor,
            lockedUnder18: Boolean(account.under18),
          },
          submittedAt: participant.submitted_at,
        }
      : null,
    prefill: prefillTags(account),
    answers: Object.fromEntries(
      answers.map((row) => [row.question_key, row.value_json]),
    ),
    calls: await listCalls(pool, ctx, account),
    tally,
  }
}

function publicContext(ctx) {
  return {
    roles: ctx.roles,
    canManage: ctx.canManage,
    canExport: ctx.canExport,
    canModerate: ctx.canModerate,
    canFacilitate: ctx.canFacilitate,
    canWrite: ctx.canWrite,
    canSee: ctx.canSee,
    preview: ctx.preview,
    mandateHolder: ctx.mandateHolder,
  }
}

async function loadTally(client, cycleId) {
  const { rows } = await client.query(
    `SELECT question_key AS key, value_json AS value FROM consult_inputs
      WHERE cycle_id = $1 AND kind = 'form_answer' AND question_key IN ('b1','c1','c2')`,
    [cycleId],
  )
  return tallyAnswers(rows)
}

async function upsertParticipant(client, ctx, account, tags, submitAnswers) {
  const roles = hubRoleTags(account, ctx.roles)
  const { rows } = await client.query(
    `INSERT INTO consult_participants
       (cycle_id, account_id, organization, wgs, region, mapa, roles, show_name, is_minor, submitted_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, CASE WHEN $10::boolean THEN now() END, now())
     ON CONFLICT (cycle_id, account_id) DO UPDATE SET
       organization = EXCLUDED.organization, wgs = EXCLUDED.wgs,
       region = EXCLUDED.region, mapa = EXCLUDED.mapa, roles = EXCLUDED.roles,
       show_name = EXCLUDED.show_name, is_minor = EXCLUDED.is_minor,
       submitted_at = COALESCE(EXCLUDED.submitted_at, consult_participants.submitted_at), updated_at = now()
     RETURNING *`,
    [
      ctx.cycle.id,
      account.id,
      tags.organization,
      tags.wgs,
      tags.region,
      tags.mapa,
      roles,
      tags.showName,
      tags.under18,
      submitAnswers,
    ],
  )
  return rows[0]
}

function displayNameFor(account, participant) {
  return participant.show_name && !participant.is_minor
    ? String(account.name || '').slice(0, 160) || null
    : null
}

export function saveResponse(account, body) {
  return saveContribution(account, body, true)
}

export function saveTags(account, body) {
  return saveContribution(account, body, false)
}

async function saveContribution(account, body, submitAnswers) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  assertWrite(ctx)
  const tags = validateTags(body?.tags, { accountUnder18: account.under18 })
  const answers = submitAnswers
    ? validateAnswers(body?.answers, { mandateHolder: ctx.mandateHolder })
    : null
  if (!tags.ok || answers?.ok === false)
    throw fail(
      400,
      'validation',
      submitAnswers
        ? 'Check the highlighted answers.'
        : 'Check the highlighted tags.',
      {
        ...tags.fields,
        ...answers?.fields,
      },
    )
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const participant = await upsertParticipant(
      client,
      ctx,
      account,
      tags.value,
      submitAnswers,
    )
    const tagJson = participantTags(participant)
    const name = displayNameFor(account, participant)
    for (const key of answers ? QUESTION_KEYS : []) {
      const value = answers.value[key]
      if (answerIsEmpty(key, value)) {
        await client.query(
          `DELETE FROM consult_inputs WHERE cycle_id=$1 AND author_account_id=$2
             AND kind='form_answer' AND question_key=$3`,
          [ctx.cycle.id, account.id, key],
        )
        continue
      }
      const question = QUESTIONS.find((item) => item.key === key)
      await client.query(
        `INSERT INTO consult_inputs
           (cycle_id, source, kind, question_key, goal_area, value_json, text_value,
            author_account_id, tags_json, show_name, is_minor, display_name, created_by)
         VALUES ($1,'platform','form_answer',$2,NULL,$3,$4,$5,$6,$7,$8,$9,$5)
         ON CONFLICT (cycle_id, author_account_id, question_key)
           WHERE kind = 'form_answer' AND author_account_id IS NOT NULL
         DO UPDATE SET value_json = EXCLUDED.value_json, text_value = EXCLUDED.text_value,
           tags_json = EXCLUDED.tags_json, show_name = EXCLUDED.show_name,
           is_minor = EXCLUDED.is_minor, display_name = EXCLUDED.display_name,
           updated_at = now()`,
        [
          ctx.cycle.id,
          key,
          JSON.stringify(value),
          question.type === 'text' ? value : '',
          account.id,
          JSON.stringify(tagJson),
          participant.show_name,
          participant.is_minor,
          name,
        ],
      )
    }
    if (!submitAnswers) {
      // Keep submitted answers and their tag snapshot, while applying privacy changes.
      await client.query(
        `UPDATE consult_inputs SET show_name=$3, is_minor=$4, display_name=$5, updated_at=now()
          WHERE cycle_id=$1 AND author_account_id=$2 AND kind='form_answer'`,
        [
          ctx.cycle.id,
          account.id,
          participant.show_name,
          participant.is_minor,
          name,
        ],
      )
    }
    // Turning "show my name" off removes the name everywhere at once.
    await applyNamePreference(
      client,
      ctx.cycle.id,
      account.id,
      participant,
      name,
    )
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
  return getOverview(account)
}

async function applyNamePreference(
  client,
  cycleId,
  accountId,
  participant,
  name,
) {
  const args = [accountId, participant.show_name, participant.is_minor, name]
  await client.query(
    `UPDATE consult_proposals SET show_name=$2, is_minor=$3, display_name=$4, updated_at=now()
      WHERE author_account_id=$1 AND cycle_id=$5 AND source='platform'`,
    [...args, cycleId],
  )
  await client.query(
    `UPDATE consult_comments c SET show_name=$2, is_minor=$3, display_name=$4
       FROM consult_proposals p
      WHERE c.proposal_id=p.id AND p.cycle_id=$5 AND c.author_account_id=$1`,
    [...args, cycleId],
  )
}

export async function deleteResponse(account) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  assertWrite(ctx)
  await pool.query(
    `DELETE FROM consult_inputs WHERE cycle_id=$1 AND author_account_id=$2 AND kind='form_answer'`,
    [ctx.cycle.id, account.id],
  )
  await pool.query(
    `UPDATE consult_participants SET submitted_at = NULL, updated_at = now()
      WHERE cycle_id=$1 AND account_id=$2`,
    [ctx.cycle.id, account.id],
  )
  return getOverview(account)
}

async function requireParticipant(client, ctx, account) {
  const participant = await loadParticipant(client, ctx.cycle.id, account.id)
  if (!participant)
    throw fail(
      409,
      'tags_required',
      'Confirm your consultation tags before posting.',
    )
  return participant
}

// ----- Proposals board ---------------------------------------------------

function proposalView(row, viewerId, comments = []) {
  return {
    id: row.id,
    source: row.source,
    callId: row.call_id,
    callSequence: row.call_sequence ?? null,
    goalArea: row.goal_area,
    goalAreaTitle: goalAreaTitle(row.goal_area),
    title: row.title,
    body: row.body,
    ask: row.ask,
    by: rowAttribution(row, 'member'),
    status: row.status,
    demo: row.is_demo,
    own:
      Boolean(viewerId) && String(row.author_account_id) === String(viewerId),
    upvotes: Number(row.vote_count || 0) + Number(row.demo_votes || 0),
    voted: Boolean(row.voted),
    commentCount: comments.filter((c) => c.status === 'published').length,
    comments,
    createdAt: row.created_at,
  }
}

function commentView(row, viewerId) {
  return {
    id: row.id,
    body: row.body,
    by: rowAttribution(row, 'member'),
    status: row.status,
    demo: row.is_demo,
    own: String(row.author_account_id) === String(viewerId),
    createdAt: row.created_at,
  }
}

export async function listProposals(account, { sort = 'top', area = '' } = {}) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  assertSee(ctx)
  if (area && !GOAL_AREA_KEYS.has(area))
    throw fail(400, 'validation', 'Choose a known goal area.')
  const order =
    sort === 'new'
      ? 'p.created_at DESC'
      : '(COALESCE(v.n,0) + p.demo_votes) DESC, p.created_at DESC'
  const { rows } = await pool.query(
    `SELECT p.*, COALESCE(v.n,0) AS vote_count, c.sequence AS call_sequence,
            EXISTS (SELECT 1 FROM consult_votes x WHERE x.proposal_id=p.id AND x.account_id=$2) AS voted
       FROM consult_proposals p
       LEFT JOIN (SELECT proposal_id, count(*)::int AS n FROM consult_votes GROUP BY proposal_id) v
         ON v.proposal_id = p.id
       LEFT JOIN consult_calls c ON c.id = p.call_id
      WHERE p.cycle_id = $1
        AND ($3 = '' OR p.goal_area = $3)
        AND (p.status = 'published' OR (p.author_account_id = $2 AND p.status IN ('pending','hidden')))
      ORDER BY ${order}
      LIMIT 300`,
    [ctx.cycle.id, account.id, area],
  )
  const ids = rows.map((row) => row.id)
  const { rows: commentRows } = ids.length
    ? await pool.query(
        `SELECT * FROM consult_comments
          WHERE proposal_id = ANY($1::uuid[])
            AND (status = 'published' OR (author_account_id = $2 AND status IN ('pending','hidden')))
          ORDER BY created_at`,
        [ids, account.id],
      )
    : { rows: [] }
  return {
    proposals: rows.map((row) =>
      proposalView(
        row,
        account.id,
        commentRows
          .filter((c) => c.proposal_id === row.id)
          .map((c) => commentView(c, account.id)),
      ),
    ),
  }
}

export async function createProposal(account, body) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  assertWrite(ctx)
  const parsed = validateProposal(body)
  if (!parsed.ok)
    throw fail(
      400,
      'validation',
      'Check the proposal and try again.',
      parsed.fields,
    )
  const participant = await requireParticipant(pool, ctx, account)
  const { rows } = await pool.query(
    `INSERT INTO consult_proposals
       (cycle_id, source, goal_area, title, body, ask, author_account_id, tags_json,
        show_name, is_minor, display_name, status)
     VALUES ($1,'platform',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING *`,
    [
      ctx.cycle.id,
      parsed.value.goalArea,
      parsed.value.title,
      parsed.value.body,
      parsed.value.ask,
      account.id,
      JSON.stringify(participantTags(participant)),
      participant.show_name,
      participant.is_minor,
      displayNameFor(account, participant),
      initialStatus({ isMinor: participant.is_minor }),
    ],
  )
  return proposalView(rows[0], account.id)
}

export async function setVote(account, proposalId, on) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  assertWrite(ctx)
  const { rows } = await pool.query(
    `SELECT id FROM consult_proposals WHERE id=$1 AND cycle_id=$2 AND status='published'`,
    [proposalId, ctx.cycle.id],
  )
  if (!rows[0]) throw fail(404, 'not_found', 'Proposal not found.')
  if (on)
    await pool.query(
      `INSERT INTO consult_votes (proposal_id, account_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [proposalId, account.id],
    )
  else
    await pool.query(
      'DELETE FROM consult_votes WHERE proposal_id=$1 AND account_id=$2',
      [proposalId, account.id],
    )
  const count = await pool.query(
    `SELECT (SELECT count(*)::int FROM consult_votes WHERE proposal_id=$1) + demo_votes AS n
       FROM consult_proposals WHERE id=$1`,
    [proposalId],
  )
  return { upvotes: count.rows[0].n, voted: Boolean(on) }
}

export async function addComment(account, proposalId, body) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  assertWrite(ctx)
  const parsed = validateComment(body)
  if (!parsed.ok)
    throw fail(400, 'validation', 'Write a comment first.', parsed.fields)
  const participant = await requireParticipant(pool, ctx, account)
  const { rows: target } = await pool.query(
    `SELECT id FROM consult_proposals WHERE id=$1 AND cycle_id=$2 AND status='published'`,
    [proposalId, ctx.cycle.id],
  )
  if (!target[0]) throw fail(404, 'not_found', 'Proposal not found.')
  const { rows } = await pool.query(
    `INSERT INTO consult_comments
       (proposal_id, author_account_id, body, tags_json, show_name, is_minor, display_name, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [
      proposalId,
      account.id,
      parsed.value.body,
      JSON.stringify(participantTags(participant)),
      participant.show_name,
      participant.is_minor,
      displayNameFor(account, participant),
      initialStatus({ isMinor: participant.is_minor }),
    ],
  )
  return commentView(rows[0], account.id)
}

export async function deleteOwnProposal(account, proposalId) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  assertWrite(ctx)
  const { rowCount } = await pool.query(
    `UPDATE consult_proposals SET status='deleted', updated_at=now()
      WHERE id=$1 AND cycle_id=$2 AND author_account_id=$3 AND source='platform' AND status <> 'deleted'`,
    [proposalId, ctx.cycle.id, account.id],
  )
  if (!rowCount) throw fail(404, 'not_found', 'Proposal not found.')
  return { ok: true }
}

// ----- Flags and moderation ---------------------------------------------

const TARGET_TABLE = {
  proposal: 'consult_proposals',
  comment: 'consult_comments',
}

async function loadTarget(client, cycleId, type, id) {
  if (!TARGET_TABLE[type]) throw fail(400, 'validation', 'Unknown item type.')
  const sql =
    type === 'proposal'
      ? 'SELECT id, status FROM consult_proposals WHERE id=$1 AND cycle_id=$2'
      : `SELECT c.id, c.status FROM consult_comments c JOIN consult_proposals p ON p.id=c.proposal_id
          WHERE c.id=$1 AND p.cycle_id=$2`
  const { rows } = await client.query(sql, [id, cycleId])
  if (!rows[0]) throw fail(404, 'not_found', 'Item not found.')
  return rows[0]
}

export async function flagItem(account, type, id, reason) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  assertSee(ctx)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const target = await loadTarget(client, ctx.cycle.id, type, id)
    await client.query(
      `INSERT INTO consult_flags (target_type, target_id, reporter_account_id, reason)
       VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
      [
        type,
        id,
        account.id,
        String(reason || '')
          .trim()
          .slice(0, 500),
      ],
    )
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM consult_flags
        WHERE target_type=$1 AND target_id=$2 AND resolved_at IS NULL`,
      [type, id],
    )
    let hidden = false
    if (shouldAutoHide(rows[0].n, target.status)) {
      await client.query(
        `UPDATE ${TARGET_TABLE[type]} SET status='hidden' WHERE id=$1`,
        [id],
      )
      await client.query(
        `INSERT INTO consult_moderation_actions (cycle_id, target_type, target_id, actor_account_id, action, note)
         VALUES ($1,$2,$3,NULL,'auto_hide',$4)`,
        [
          ctx.cycle.id,
          type,
          id,
          `Hidden automatically after ${rows[0].n} flags.`,
        ],
      )
      hidden = true
    }
    await client.query('COMMIT')
    return { flagged: true, hidden }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function moderationQueue(account) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  if (!ctx.canModerate)
    throw fail(403, 'forbidden', 'Moderator access required.')
  const flagCounts = `(SELECT count(*)::int FROM consult_flags f
      WHERE f.target_type=$2 AND f.target_id=x.id AND f.resolved_at IS NULL)`
  const { rows: proposals } = await pool.query(
    `SELECT x.*, ${flagCounts} AS open_flags FROM consult_proposals x
      WHERE x.cycle_id=$1 AND (x.status IN ('pending','hidden') OR ${flagCounts} > 0)
      ORDER BY x.created_at`,
    [ctx.cycle.id, 'proposal'],
  )
  const { rows: comments } = await pool.query(
    `SELECT x.*, p.title AS proposal_title, ${flagCounts} AS open_flags
       FROM consult_comments x JOIN consult_proposals p ON p.id=x.proposal_id
      WHERE p.cycle_id=$1 AND (x.status IN ('pending','hidden') OR ${flagCounts} > 0)
      ORDER BY x.created_at`,
    [ctx.cycle.id, 'comment'],
  )
  const { rows: log } = await pool.query(
    `SELECT m.*, a.name AS actor_name FROM consult_moderation_actions m
       LEFT JOIN hub_accounts a ON a.id = m.actor_account_id
      WHERE m.cycle_id=$1 ORDER BY m.created_at DESC LIMIT 100`,
    [ctx.cycle.id],
  )
  // Moderators see the Council view of tags (minor flag included) but the
  // same naming rule.
  const item = (type) => (row) => ({
    type,
    id: row.id,
    title: row.title || row.proposal_title || '',
    body: row.body,
    status: row.status,
    openFlags: row.open_flags,
    by: rowAttribution(row, 'council'),
    demo: row.is_demo,
    createdAt: row.created_at,
  })
  return {
    items: [
      ...proposals.map(item('proposal')),
      ...comments.map(item('comment')),
    ],
    log: log.map((row) => ({
      id: row.id,
      targetType: row.target_type,
      targetId: row.target_id,
      action: row.action,
      note: row.note,
      actor:
        row.actor_name ||
        (row.action === 'auto_hide' ? 'Automatic' : 'Removed account'),
      createdAt: row.created_at,
    })),
  }
}

export async function moderate(account, type, id, action, note) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  if (!ctx.canModerate)
    throw fail(403, 'forbidden', 'Moderator access required.')
  const reason = String(note || '')
    .trim()
    .slice(0, 1000)
  if (reason.length < 3)
    throw fail(400, 'validation', 'Give a short reason for the record.', {
      note: 'Give a short reason.',
    })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const target = await loadTarget(client, ctx.cycle.id, type, id)
    const next = nextModerationStatus(action, target.status)
    if (!next)
      throw fail(
        409,
        'invalid_transition',
        `Cannot ${action} an item that is ${target.status}.`,
      )
    await client.query(
      `UPDATE ${TARGET_TABLE[type]} SET status=$2 WHERE id=$1`,
      [id, next],
    )
    if (action !== 'hide')
      await client.query(
        `UPDATE consult_flags SET resolved_by=$3, resolved_at=now()
          WHERE target_type=$1 AND target_id=$2 AND resolved_at IS NULL`,
        [type, id, account.id],
      )
    await client.query(
      `INSERT INTO consult_moderation_actions (cycle_id, target_type, target_id, actor_account_id, action, note)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [ctx.cycle.id, type, id, account.id, action, reason],
    )
    await recordAudit({
      actorId: account.id,
      action: `youngo2027.moderation.${action}`,
      targetType: `consult_${type}`,
      targetId: id,
      before: { status: target.status },
      after: { status: next },
      reason,
      client,
    })
    await client.query('COMMIT')
    return { status: next }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

// ----- Calls ------------------------------------------------------------

async function listCalls(client, ctx, account) {
  const { rows } = await client.query(
    `SELECT c.*, (SELECT count(*)::int FROM consult_call_rsvps r WHERE r.call_id=c.id) AS rsvps,
            EXISTS (SELECT 1 FROM consult_call_rsvps r WHERE r.call_id=c.id AND r.account_id=$2) AS going,
            (SELECT count(*)::int FROM consult_inputs i WHERE i.call_id=c.id) AS points
       FROM consult_calls c WHERE c.cycle_id=$1 ORDER BY c.starts_at`,
    [ctx.cycle.id, account.id],
  )
  return rows.map((row) => ({
    id: row.id,
    sequence: row.sequence,
    title: row.title,
    topic: row.topic,
    startsAt: row.starts_at,
    durationMin: row.duration_min,
    timeConfirmed: Boolean(row.time_confirmed),
    // Only signed-in members reach this code path.
    meetingUrl: row.meeting_url || '',
    notesUrl: row.notes_url || '',
    attendeeCount: row.attendee_count,
    rsvps: row.rsvps,
    going: row.going,
    points: row.points,
    demo: row.is_demo,
  }))
}

export async function setRsvp(account, callId, on) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  assertSee(ctx)
  if (!['draft', 'open'].includes(ctx.cycle.phase))
    throw fail(409, 'closed', 'The consultation calls are over.')
  const { rows } = await pool.query(
    'SELECT starts_at, duration_min FROM consult_calls WHERE id=$1 AND cycle_id=$2',
    [callId, ctx.cycle.id],
  )
  const call = rows[0]
  if (!call) throw fail(404, 'not_found', 'Call not found.')
  if (
    Date.now() >=
    consultationCallEndsAt({
      startsAt: call.starts_at,
      durationMin: call.duration_min,
    })
  )
    throw fail(409, 'call_ended', 'This consultation call has ended.')
  if (on)
    await pool.query(
      'INSERT INTO consult_call_rsvps (call_id, account_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
      [callId, account.id],
    )
  else
    await pool.query(
      'DELETE FROM consult_call_rsvps WHERE call_id=$1 AND account_id=$2',
      [callId, account.id],
    )
  return { calls: await listCalls(pool, ctx, account) }
}

export async function saveCall(account, callId, body) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  if (!ctx.canManage) throw fail(403, 'forbidden', 'Admin access required.')
  const parsed = validateCall(body)
  if (!parsed.ok)
    throw fail(400, 'validation', 'Check the call details.', parsed.fields)
  const v = parsed.value
  let row
  if (callId) {
    const { rows } = await pool.query(
      `UPDATE consult_calls SET title=$3, topic=$4, starts_at=$5, duration_min=$6,
         meeting_url=$7, notes_url=$8, time_confirmed=$9, updated_at=now()
       WHERE id=$1 AND cycle_id=$2 RETURNING *`,
      [
        callId,
        ctx.cycle.id,
        v.title,
        v.topic,
        v.startsAt,
        v.durationMin,
        v.meetingUrl,
        v.notesUrl,
        v.timeConfirmed,
      ],
    )
    row = rows[0]
    if (!row) throw fail(404, 'not_found', 'Call not found.')
  } else {
    const { rows } = await pool.query(
      `INSERT INTO consult_calls (cycle_id, sequence, title, topic, starts_at, duration_min, meeting_url, notes_url, created_by, time_confirmed)
       VALUES ($1, (SELECT COALESCE(max(sequence),0)+1 FROM consult_calls WHERE cycle_id=$1 AND NOT is_demo),
               $2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        ctx.cycle.id,
        v.title,
        v.topic,
        v.startsAt,
        v.durationMin,
        v.meetingUrl,
        v.notesUrl,
        account.id,
        v.timeConfirmed,
      ],
    )
    row = rows[0]
  }
  await recordAudit({
    actorId: account.id,
    action: callId ? 'youngo2027.call.updated' : 'youngo2027.call.created',
    targetType: 'consult_call',
    targetId: row.id,
    after: {
      title: v.title,
      startsAt: v.startsAt,
      timeConfirmed: v.timeConfirmed,
      hasLink: Boolean(v.meetingUrl),
    },
  })
  return { calls: await listCalls(pool, ctx, account) }
}

export async function listCallPoints(account, callId) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  if (!ctx.canFacilitate && !ctx.canExport)
    throw fail(403, 'forbidden', 'Facilitator access required.')
  const { rows } = await pool.query(
    `SELECT i.*, a.name AS logged_by FROM consult_inputs i
       LEFT JOIN hub_accounts a ON a.id = i.created_by
      WHERE i.cycle_id=$1 AND i.kind='call_point' AND i.call_id=$2
      ORDER BY i.created_at`,
    [ctx.cycle.id, callId],
  )
  return {
    points: rows.map((row) => ({
      id: row.id,
      goalArea: row.goal_area,
      goalAreaTitle: goalAreaTitle(row.goal_area),
      pointType: row.point_type,
      text: row.text_value,
      by: rowAttribution(row, 'council'),
      loggedBy: row.logged_by || '',
      demo: row.is_demo,
      createdAt: row.created_at,
    })),
  }
}

export async function logCallPoint(account, callId, body) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  if (!ctx.canFacilitate)
    throw fail(403, 'forbidden', 'Facilitator access required.')
  if (!ctx.open)
    throw fail(409, 'closed', 'Call input is closed for this phase.')
  const parsed = validateCallPoint(body)
  const v = parsed.value
  if (v.publishAsProposal && v.text.length < 20)
    parsed.fields.text = 'A proposal needs at least a sentence or two.'
  if (!parsed.ok || parsed.fields.text)
    throw fail(400, 'validation', 'Check the call point.', parsed.fields)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { rows: call } = await client.query(
      'SELECT id, sequence FROM consult_calls WHERE id=$1 AND cycle_id=$2',
      [callId, ctx.cycle.id],
    )
    if (!call[0]) throw fail(404, 'not_found', 'Call not found.')
    const displayName = v.showName && !v.speakerUnder18 ? v.speakerName : null
    const { rows } = await client.query(
      `INSERT INTO consult_inputs
         (cycle_id, source, kind, goal_area, point_type, text_value, call_id,
          tags_json, show_name, is_minor, display_name, created_by)
       VALUES ($1,'call','call_point',$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [
        ctx.cycle.id,
        v.goalArea,
        v.pointType,
        v.text,
        callId,
        JSON.stringify(v.tags),
        Boolean(displayName),
        v.speakerUnder18,
        displayName,
        account.id,
      ],
    )
    let proposalId = null
    if (v.publishAsProposal) {
      const { rows: proposal } = await client.query(
        `INSERT INTO consult_proposals
           (cycle_id, source, call_id, goal_area, title, body, author_account_id, tags_json,
            show_name, is_minor, display_name, status)
         VALUES ($1,'call',$2,$3,$4,$5,NULL,$6,$7,$8,$9,$10) RETURNING id`,
        [
          ctx.cycle.id,
          callId,
          v.goalArea,
          (v.proposalTitle.length >= 5 ? v.proposalTitle : v.text).slice(
            0,
            140,
          ),
          v.text,
          JSON.stringify(v.tags),
          Boolean(displayName),
          v.speakerUnder18,
          displayName,
          initialStatus({ isMinor: v.speakerUnder18 }),
        ],
      )
      proposalId = proposal[0].id
    }
    await client.query('COMMIT')
    return { id: rows[0].id, proposalId }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function setAttendeeCount(account, callId, count) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  if (!ctx.canFacilitate)
    throw fail(403, 'forbidden', 'Facilitator access required.')
  const n =
    typeof count === 'number' || (typeof count === 'string' && count.trim())
      ? Number(count)
      : NaN
  if (!Number.isInteger(n) || n < 0 || n > 100000)
    throw fail(400, 'validation', 'Give the number of attendees.')
  const { rowCount } = await pool.query(
    'UPDATE consult_calls SET attendee_count=$3, updated_at=now() WHERE id=$1 AND cycle_id=$2',
    [callId, ctx.cycle.id, n],
  )
  if (!rowCount) throw fail(404, 'not_found', 'Call not found.')
  return { attendeeCount: n }
}

// ----- Admin -------------------------------------------------------------

function requireManage(ctx) {
  if (!ctx.canManage) throw fail(403, 'forbidden', 'Admin access required.')
}

function adminReason(value) {
  const reason = String(value || '').trim()
  if (reason.length < 8)
    throw fail(
      400,
      'validation',
      'Give a reason of at least 8 characters for the audit log.',
      {
        reason: 'Give a reason for the audit log.',
      },
    )
  return reason.slice(0, 500)
}

export async function updateCycle(account, body) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  requireManage(ctx)
  const reason = adminReason(body?.reason)
  const before = ctx.cycle
  const phase = body?.phase ?? before.phase
  if (!PHASES.includes(phase)) throw fail(400, 'validation', 'Unknown phase.')
  const date = (key, current) => {
    if (body?.[key] === undefined) return current
    if (!body[key]) return null
    const d = new Date(body[key])
    if (Number.isNaN(d.getTime()))
      throw fail(400, 'validation', `Check ${key}.`)
    return d.toISOString()
  }
  const opensAt = date('opensAt', before.opensAt)
  const closesAt = date('closesAt', before.closesAt)
  if (
    (body?.opensAt !== undefined ||
      body?.closesAt !== undefined ||
      phase === 'open') &&
    opensAt &&
    closesAt &&
    new Date(opensAt) >= new Date(closesAt)
  )
    throw fail(400, 'validation', 'Closing time must be after opening time.', {
      closesAt: 'Set a closing time after the opening time.',
    })
  const url = (key, current) => {
    if (body?.[key] === undefined) return current || ''
    const value = String(body[key] || '')
      .trim()
      .slice(0, 500)
    if (value && !/^https:\/\//.test(value))
      throw fail(400, 'validation', 'Use https:// links.')
    return value
  }
  const workplanUrl =
    body?.workplanUrl === undefined
      ? before.workplanUrl
      : typeof body.workplanUrl === 'string'
        ? body.workplanUrl.trim()
        : (body.workplanUrl ?? '')
  if (
    (phase === 'published' ||
      (body?.workplanUrl !== undefined && workplanUrl !== '')) &&
    !isPublicWorkplanUrl(workplanUrl)
  ) {
    throw fail(
      400,
      'validation',
      'Add a public HTTPS workplan link before publishing.',
      {
        workplanUrl: 'Enter a valid HTTPS URL for the public workplan.',
      },
    )
  }
  const publicationDue =
    body?.publicationDue === undefined
      ? before.publicationDue
      : body.publicationDue || null
  if (
    publicationDue !== null &&
    (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(publicationDue) ||
      !Number.isFinite(Date.parse(publicationDue)) ||
      new Date(publicationDue).toISOString().slice(0, 10) !== publicationDue)
  )
    throw fail(400, 'validation', 'Check the proposed publication date.')
  const preview =
    body?.previewMode === undefined
      ? before.previewStored
      : Boolean(body.previewMode)
  const { rows } = await pool.query(
    `UPDATE consult_cycles SET phase=$2, preview_mode=$3, opens_at=$4, closes_at=$5,
       council_draft_due=$6, decision_due=$7, workplan_url=$8, record_url=$9, publication_due=$10,
       published_at = CASE WHEN $2='published' AND published_at IS NULL THEN now() ELSE published_at END,
       updated_at=now()
     WHERE id=$1 RETURNING *, publication_due::text AS publication_due_iso`,
    [
      before.id,
      phase,
      preview,
      opensAt,
      closesAt,
      date('councilDraftDue', before.councilDraftDue),
      date('decisionDue', before.decisionDue),
      workplanUrl,
      url('recordUrl', before.recordUrl),
      publicationDue,
    ],
  )
  const after = cycleView(rows[0])
  await recordAudit({
    actorId: account.id,
    action:
      before.phase !== after.phase
        ? 'youngo2027.phase.changed'
        : 'youngo2027.cycle.updated',
    targetType: 'consult_cycle',
    targetId: before.id,
    before: {
      phase: before.phase,
      previewMode: before.previewStored,
      closesAt: before.closesAt,
      publicationDue: before.publicationDue,
    },
    after: {
      phase: after.phase,
      previewMode: after.previewStored,
      closesAt: after.closesAt,
      publicationDue: after.publicationDue,
    },
    reason,
  })
  return { cycle: after }
}

export async function listRoles(account) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  requireManage(ctx)
  const { rows } = await pool.query(
    `SELECT r.role, r.account_id, a.name, a.email FROM consult_roles r
       JOIN hub_accounts a ON a.id = r.account_id
      WHERE r.cycle_id=$1 ORDER BY r.role, a.name`,
    [ctx.cycle.id],
  )
  return {
    roles: rows.map((row) => ({
      role: row.role,
      accountId: row.account_id,
      name: row.name,
      email: row.email,
    })),
  }
}

export async function setRole(account, body) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  requireManage(ctx)
  const reason = adminReason(body?.reason)
  const role = String(body?.role || '')
  if (!CONSULT_ROLES.includes(role))
    throw fail(400, 'validation', 'Unknown role.')
  const email = String(body?.email || '')
    .trim()
    .toLowerCase()
  const { rows } = await pool.query(
    'SELECT id FROM hub_accounts WHERE lower(email) = $1',
    [email],
  )
  if (!rows[0])
    throw fail(404, 'not_found', 'No Hub account uses that email address.', {
      email: 'No Hub account uses that email.',
    })
  const enabled = body?.enabled !== false
  if (enabled)
    await pool.query(
      `INSERT INTO consult_roles (cycle_id, account_id, role, assigned_by)
       VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
      [ctx.cycle.id, rows[0].id, role, account.id],
    )
  else
    await pool.query(
      'DELETE FROM consult_roles WHERE cycle_id=$1 AND account_id=$2 AND role=$3',
      [ctx.cycle.id, rows[0].id, role],
    )
  await recordAudit({
    actorId: account.id,
    action: enabled ? 'youngo2027.role.assigned' : 'youngo2027.role.removed',
    targetType: 'hub_account',
    targetId: rows[0].id,
    after: { role, cycle: ctx.cycle.slug },
    reason,
  })
  return listRoles(account)
}

// ----- Demo data for the Council preview ----------------------------------

export async function loadDemo(account, { reason } = {}) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  requireManage(ctx)
  const why = adminReason(reason)
  const result = await seedDemoData(pool, ctx.cycle.id)
  await recordAudit({
    actorId: account.id,
    action: 'youngo2027.demo.loaded',
    targetType: 'consult_cycle',
    targetId: ctx.cycle.id,
    after: result,
    reason: why,
  })
  return result
}

export async function seedDemoData(pool, cycleId) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await clearDemoRows(client, cycleId)
    const { rows: calls } = await client.query(
      'SELECT id, sequence FROM consult_calls WHERE cycle_id=$1 AND NOT is_demo ORDER BY sequence',
      [cycleId],
    )
    let callId = calls[0]?.id
    if (!callId) {
      const { rows } = await client.query(
        `INSERT INTO consult_calls (cycle_id, sequence, title, topic, starts_at, is_demo)
         VALUES ($1, 90, 'Demo call', 'Demo only', now() + interval '3 days', true) RETURNING id`,
        [cycleId],
      )
      callId = rows[0].id
    }
    let responses = 0
    for (const response of DEMO_RESPONSES) {
      responses += 1
      for (const [key, value] of Object.entries(response.answers)) {
        await client.query(
          `INSERT INTO consult_inputs
             (cycle_id, source, kind, question_key, value_json, text_value, tags_json,
              show_name, is_minor, display_name, is_demo)
           VALUES ($1,'platform','form_answer',$2,$3,$4,$5,$6,$7,$8,true)`,
          [
            cycleId,
            key,
            JSON.stringify(value),
            typeof value === 'string' ? value : '',
            JSON.stringify(response.tags),
            Boolean(response.name),
            Boolean(response.minor),
            response.minor ? null : response.name || null,
          ],
        )
      }
    }
    let proposals = 0
    for (const item of DEMO_PROPOSALS) {
      const { rows } = await client.query(
        `INSERT INTO consult_proposals
           (cycle_id, source, call_id, goal_area, title, body, ask, tags_json, show_name,
            is_minor, display_name, status, demo_votes, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true) RETURNING id`,
        [
          cycleId,
          item.fromCall ? 'call' : 'platform',
          item.fromCall ? callId : null,
          item.goalArea,
          item.title,
          item.body,
          item.ask || '',
          JSON.stringify(item.tags),
          Boolean(item.name),
          Boolean(item.minor),
          item.minor ? null : item.name || null,
          item.status || 'published',
          item.upvotes || 0,
        ],
      )
      proposals += 1
      for (const comment of item.comments || [])
        await client.query(
          `INSERT INTO consult_comments
             (proposal_id, body, tags_json, show_name, is_minor, display_name, status, is_demo)
           VALUES ($1,$2,$3,$4,false,$5,'published',true)`,
          [
            rows[0].id,
            comment.body,
            JSON.stringify(comment.tags),
            Boolean(comment.name),
            comment.name || null,
          ],
        )
    }
    for (const point of DEMO_CALL_POINTS)
      await client.query(
        `INSERT INTO consult_inputs
           (cycle_id, source, kind, goal_area, point_type, text_value, call_id, tags_json,
            show_name, is_minor, display_name, is_demo)
         VALUES ($1,'call','call_point',$2,$3,$4,$5,$6,$7,false,$8,true)`,
        [
          cycleId,
          point.goalArea,
          point.pointType,
          point.text,
          callId,
          JSON.stringify(point.tags),
          Boolean(point.name),
          point.name || null,
        ],
      )
    await client.query('COMMIT')
    return { responses, proposals, callPoints: DEMO_CALL_POINTS.length }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

async function clearDemoRows(client, cycleId) {
  const removed = {}
  removed.inputs = (
    await client.query(
      'DELETE FROM consult_inputs WHERE cycle_id=$1 AND is_demo',
      [cycleId],
    )
  ).rowCount
  removed.comments = (
    await client.query(
      `DELETE FROM consult_comments c USING consult_proposals p
        WHERE c.proposal_id=p.id AND p.cycle_id=$1 AND c.is_demo`,
      [cycleId],
    )
  ).rowCount
  removed.proposals = (
    await client.query(
      'DELETE FROM consult_proposals WHERE cycle_id=$1 AND is_demo',
      [cycleId],
    )
  ).rowCount
  removed.calls = (
    await client.query(
      'DELETE FROM consult_calls WHERE cycle_id=$1 AND is_demo',
      [cycleId],
    )
  ).rowCount
  return removed
}

export async function clearDemo(account, { reason } = {}) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  requireManage(ctx)
  const why = adminReason(reason)
  const removed = await clearDemoRows(pool, ctx.cycle.id)
  await recordAudit({
    actorId: account.id,
    action: 'youngo2027.demo.cleared',
    targetType: 'consult_cycle',
    targetId: ctx.cycle.id,
    after: removed,
    reason: why,
  })
  return removed
}

// ----- Council export ----------------------------------------------------

export async function buildExport(account, format) {
  const pool = requirePool()
  const ctx = await contextFor(account, pool)
  if (!ctx.canExport)
    throw fail(403, 'forbidden', 'Council or admin access required.')
  const cycleId = ctx.cycle.id
  const { rows: inputs } = await pool.query(
    `SELECT i.*, c.sequence AS call_sequence, c.title AS call_title FROM consult_inputs i
       LEFT JOIN consult_calls c ON c.id = i.call_id
      WHERE i.cycle_id=$1 ORDER BY i.kind, i.created_at`,
    [cycleId],
  )
  const { rows: proposals } = await pool.query(
    `SELECT p.*, c.sequence AS call_sequence, c.title AS call_title,
            (SELECT count(*)::int FROM consult_votes v WHERE v.proposal_id=p.id) + p.demo_votes AS upvotes,
            (SELECT count(*)::int FROM consult_comments m WHERE m.proposal_id=p.id AND m.status='published') AS comments
       FROM consult_proposals p LEFT JOIN consult_calls c ON c.id = p.call_id
      WHERE p.cycle_id=$1 AND p.status <> 'deleted' ORDER BY p.created_at`,
    [cycleId],
  )
  const { rows: comments } = await pool.query(
    `SELECT m.*, p.title AS proposal_title FROM consult_comments m
       JOIN consult_proposals p ON p.id=m.proposal_id
      WHERE p.cycle_id=$1 AND m.status <> 'deleted' ORDER BY m.created_at`,
    [cycleId],
  )
  const tagCols = (row) => {
    const by = rowAttribution(row, 'council')
    return {
      name: by.name || '',
      organization: by.organization || '',
      wgs: by.wgLabels,
      region: by.region || '',
      mapa: by.mapa ? 'yes' : '',
      roles: by.roles,
      minor: by.minor ? 'yes' : '',
      demo: row.is_demo ? 'yes' : '',
      createdAt: new Date(row.created_at).toISOString(),
    }
  }
  const callLabel = (row) =>
    row.call_sequence ? `Call ${row.call_sequence}: ${row.call_title}` : ''
  const answerRows = inputs
    .filter((row) => row.kind === 'form_answer')
    .map((row) => ({
      record: 'form_answer',
      source: 'platform',
      id: row.id,
      question:
        `${row.question_key.toUpperCase()} ${QUESTIONS.find((q) => q.key === row.question_key)?.prompt || ''}`.trim(),
      value: formatAnswer(row.question_key, row.value_json),
      ...tagCols(row),
    }))
  const callRows = inputs
    .filter((row) => row.kind === 'call_point')
    .map((row) => ({
      record: 'call_point',
      source: 'call',
      id: row.id,
      call: callLabel(row),
      goalArea: goalAreaTitle(row.goal_area),
      pointType: row.point_type,
      text: row.text_value,
      ...tagCols(row),
    }))
  const proposalRows = proposals.map((row) => ({
    record: 'proposal',
    source: row.source,
    id: row.id,
    call: callLabel(row),
    goalArea: goalAreaTitle(row.goal_area),
    title: row.title,
    text: [row.body, row.ask && `Ask: ${row.ask}`].filter(Boolean).join('\n\n'),
    upvotes: row.upvotes,
    comments: row.comments,
    status: row.status,
    ...tagCols(row),
  }))
  const commentRows = comments.map((row) => ({
    record: 'comment',
    source: 'platform',
    id: row.id,
    title: row.proposal_title,
    text: row.body,
    status: row.status,
    ...tagCols(row),
  }))
  await recordAudit({
    actorId: account.id,
    action: 'youngo2027.export',
    targetType: 'consult_cycle',
    targetId: cycleId,
    after: {
      format,
      answers: answerRows.length,
      proposals: proposalRows.length,
      callPoints: callRows.length,
      comments: commentRows.length,
    },
  })
  const stamp = new Date().toISOString().slice(0, 10)
  if (format === 'xlsx') {
    return {
      filename: `youngo-2027-input-${stamp}.xlsx`,
      contentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      body: buildXlsx([
        { name: 'Form answers', columns: EXPORT_COLUMNS, rows: answerRows },
        { name: 'Proposals', columns: EXPORT_COLUMNS, rows: proposalRows },
        { name: 'Call input', columns: EXPORT_COLUMNS, rows: callRows },
        { name: 'Comments', columns: EXPORT_COLUMNS, rows: commentRows },
      ]),
    }
  }
  return {
    filename: `youngo-2027-input-${stamp}.csv`,
    contentType: 'text/csv; charset=utf-8',
    body:
      '\ufeff' +
      toCsv(EXPORT_COLUMNS, [
        ...answerRows,
        ...proposalRows,
        ...callRows,
        ...commentRows,
      ]),
  }
}
