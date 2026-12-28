import { linkTextToPlain } from '../../../shared/linkText.js'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPool } from '../db.js'
import { readJson } from '../jsonFile.js'
import { workingGroupLabel } from '../../../shared/workingGroups.js'
import {
  NGO_REQUEST_STATUS_LABELS,
  ngoRequestKindLabel,
} from '../../../shared/ngoRequests.js'
import { POLICY_STREAMS } from '../../../shared/policyNews.js'
import { dispatchNotification, notifySafely } from './dispatcher.js'
import { joinedWorkingGroupOrAnySql } from '../wgMembership.js'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../data',
)

/**
 * Domain triggers. Each turns one thing that happened in the Hub into a
 * notification for the people it concerns. They run after the original action
 * has committed and never throw into it (see notifySafely).
 *
 * Recipients come from source records, never from the request, and every
 * dedupe base names the event so a retry cannot notify anyone twice.
 */

function plain(value, max = 200) {
  // [label](url) links read as "label (url)" in push, inbox and email text.
  return linkTextToPlain(String(value ?? ''))
    .replace(/<[^>]*>/g, ' ')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function dateLabel(value) {
  const at = new Date(value)
  if (!Number.isFinite(at.getTime())) return ''
  return at.toISOString().slice(0, 10)
}

async function activeAccountIds(sql, params = []) {
  const pool = getPool()
  if (!pool) return []
  const { rows } = await pool.query(sql, params)
  return rows.map((row) => String(row.id))
}

// Verified, active members only: anyone else is sent to the course gate when
// they follow the link, so a notification would lead nowhere.
const MEMBER_FILTER = `a.hub_access_status='active'
  AND a.membership_status NOT IN ('expired','terminated','rejected')
  AND (a.member_status='verified' OR a.role IN ('admin','focal_point'))`

export async function verifiedMemberIds({ wg = null } = {}) {
  const pool = getPool()
  if (!pool) {
    const { resolveRecipients } = await import('./dispatcher.js')
    return resolveRecipients(
      wg ? { type: 'working_group', ids: [wg] } : { type: 'all_active' },
    )
  }
  return activeAccountIds(
    `SELECT a.id FROM hub_accounts a WHERE ${MEMBER_FILTER}
       AND ${joinedWorkingGroupOrAnySql('a', '$1')}`,
    [wg],
  )
}

/** Platform administrators, Focal Points and confirmed GCT members. */
export async function claimAdministratorIds() {
  return activeAccountIds(
    `SELECT a.id FROM hub_accounts a
      WHERE a.hub_access_status='active' AND a.role IN ('admin','focal_point')
     UNION
     SELECT c.account_id FROM constituency_role_claims c
       JOIN hub_accounts a ON a.id=c.account_id
      WHERE c.kind='gct_member' AND c.status='confirmed'
        AND a.hub_access_status='active'`,
  )
}

export async function bodyParticipantIds(bodyId) {
  return activeAccountIds(
    `SELECT DISTINCT s.account_id AS id FROM account_assignments s
       JOIN hub_accounts a ON a.id=s.account_id
      WHERE s.scope_type='body' AND s.scope_id=$1 AND s.status='active'
        AND s.starts_at <= now() AND (s.ends_at IS NULL OR s.ends_at > now())
        AND a.hub_access_status='active'`,
    [bodyId],
  )
}

export async function contentReviewerIds() {
  return activeAccountIds(
    `SELECT a.id FROM hub_accounts a
      WHERE a.hub_access_status='active'
        AND (a.role='admin' OR a.team_roles && ARRAY['content_publisher']::text[])`,
  )
}

/** Active platform administrators, who triage Hub improvement tickets. */
export async function administratorIds() {
  const pool = getPool()
  if (!pool) {
    return readJson(path.join(dataDir, 'hub-accounts.json'), [])
      .filter(
        (a) =>
          a.role === 'admin' &&
          (a.hub_access_status ?? a.hubAccessStatus) === 'active',
      )
      .map((a) => String(a.id))
  }
  return activeAccountIds(
    `SELECT a.id FROM hub_accounts a
      WHERE a.hub_access_status='active' AND a.role='admin'`,
  )
}

/**
 * A new improvement ticket: tell the administrators. In-app and push only. Email
 * is off so a burst of tickets can never fill an inbox, and the submitter is
 * never notified about their own ticket.
 */
export async function notifyFeedbackTicket(ticket, actorId, env) {
  if (!ticket?.id) return null
  return notifySafely(
    async () => ({
      recipients: await administratorIds(),
      excludeAccountId: actorId || null,
      category: 'action_point',
      kind: 'feedback_ticket_new',
      title: `${ticket.ref || 'New ticket'}: ${plain(ticket.pageTitle || 'Hub', 60)}${
        ticket.sectionTitle ? ` › ${plain(ticket.sectionTitle, 60)}` : ''
      }`,
      body: plain(ticket.body || ticket.title, 160),
      scopeLabel: 'Improvement tickets',
      actionUrl: `/staff/review?ticket=${encodeURIComponent(ticket.id)}`,
      actionLabel: 'Open ticket',
      sourceType: 'feedback_ticket',
      sourceId: ticket.id,
      dedupeBase: `feedback_ticket:${ticket.id}`,
      actorId: actorId || null,
      channels: { email: false },
    }),
    env,
  )
}

/** Admins and the Membership Team, who answer organisation requests. */
async function requestStaffIds() {
  const pool = getPool()
  if (!pool) return administratorIds()
  return activeAccountIds(
    `SELECT a.id FROM hub_accounts a
      WHERE a.hub_access_status='active'
        AND (a.role='admin' OR EXISTS (
          SELECT 1 FROM account_assignments s
          WHERE s.account_id=a.id AND s.scope_type='team'
            AND s.scope_id='membership_team' AND s.status='active'
            AND s.starts_at <= now() AND (s.ends_at IS NULL OR s.ends_at > now())
        ))`,
  )
}

/**
 * An organisation sent YOUNGO a request. The alert names only the kind of
 * request: titles can contain a person's name and pushes show on lock screens.
 */
export async function notifyNgoRequestSent(request, actorId, env) {
  if (!request?.id || !request.submitted_at) return null
  return notifySafely(
    async () => ({
      recipients: await requestStaffIds(),
      excludeAccountId: actorId,
      category: 'action_point',
      kind: 'ngo_request_new',
      title: `Organisation request: ${ngoRequestKindLabel(request.kind)}`,
      body: request.deadline_at
        ? `Needed by ${dateLabel(request.deadline_at)}`
        : 'Waiting for an answer.',
      scopeLabel: 'Organisation requests',
      actionUrl: '/staff/review/requests',
      actionLabel: 'Open requests',
      sourceType: 'ngo_request',
      sourceId: request.id,
      dedupeBase: `ngo_request:${request.id}`,
      actorId,
      channels: { email: false },
    }),
    env,
  )
}

/** YOUNGO answered: tell the people who can act for the organisation. */
export async function notifyNgoRequestAnswered(request, actorId, env) {
  if (!request?.id) return null
  return notifySafely(
    async () => ({
      recipients: await activeAccountIds(
        `SELECT DISTINCT s.member_account_id AS id FROM ngo_seats s
          WHERE s.org_account_id=$1 AND s.status='active'
            AND s.seat_role IN ('owner','representative')
            AND s.member_account_id IS NOT NULL`,
        [request.orgAccountId],
      ),
      excludeAccountId: actorId,
      category: 'action_point',
      kind: 'ngo_request_answered',
      title: `Your ${ngoRequestKindLabel(request.kind)} request: ${NGO_REQUEST_STATUS_LABELS[request.status] || request.status}`,
      body: request.staffNote
        ? 'YOUNGO replied. Open the request to read it.'
        : 'YOUNGO updated this request.',
      scopeLabel: 'NGO platform',
      actionUrl: '/ngo',
      actionLabel: 'Open your requests',
      sourceType: 'ngo_request',
      sourceId: request.id,
      dedupeBase: `ngo_request_answered:${request.id}:${new Date(request.updatedAt).getTime()}`,
      actorId,
    }),
    env,
  )
}

/** A published announcement: constituency-wide, or only the working group's. */
export async function notifyAnnouncementPublished(publication, env) {
  if (publication?.contentType !== 'announcement') return null
  const p = publication.payload || {}
  const slug = publication.contentKey
  const wg = p.wg ? String(p.wg.slug || p.wg) : null
  return notifySafely(
    async () => ({
      recipients: await verifiedMemberIds({ wg }),
      excludeAccountId: publication.publishedBy,
      category: wg ? 'group_mail' : 'announcement',
      kind: 'announcement_published',
      title: plain(p.title, 160),
      body: plain(p.intro || p.body, 220),
      scopeLabel: wg ? workingGroupLabel(wg) : 'Announcement',
      actionUrl: wg ? `/groups/${wg}` : '/',
      actionLabel: p.ctaLabel ? plain(p.ctaLabel, 60) : 'Read more',
      sourceType: 'announcement',
      sourceId: slug,
      dedupeBase: `announcement:${slug}`,
      actorId: publication.publishedBy,
      expiresAt: p.ctaDeadlineAt || null,
    }),
    env,
  )
}

/** A reviewed policy-news resource. Opt-in for device push (see defaults). */
export async function notifyPolicyNewsPublished(publication, env) {
  const p = publication?.payload || {}
  if (publication?.contentType !== 'resource' || !p.policyNews) return null
  const stream = POLICY_STREAMS[p.policyNews.stream] || 'Policy news'
  return notifySafely(
    async () => ({
      recipients: await verifiedMemberIds(),
      excludeAccountId: publication.publishedBy,
      category: 'policy_news',
      kind: 'policy_news_published',
      title: plain(p.title, 160),
      body: plain(p.policyNews.significance, 220),
      scopeLabel: stream,
      actionUrl: '/policy-news',
      actionLabel: 'Read the update',
      sourceType: 'policy_news',
      sourceId: publication.contentKey,
      dedupeBase: `policy_news:${publication.contentKey}`,
      actorId: publication.publishedBy,
      expiresAt: p.policyNews.deadlineAt || null,
    }),
    env,
  )
}

/** A draft was submitted: tell the people who can review it. */
export async function notifyReviewRequested(item, env) {
  if (!item?.id) return null
  return notifySafely(
    async () => ({
      recipients: await contentReviewerIds(),
      excludeAccountId: item.createdBy,
      category: 'action_point',
      kind: 'content_review_requested',
      title: `Review requested: ${plain(item.payload?.title || item.contentKey, 120)}`,
      body: `A ${item.contentType} draft is waiting for review.`,
      scopeLabel: 'Content studio',
      actionUrl: `/staff/content?item=${encodeURIComponent(item.id)}`,
      actionLabel: 'Open the draft',
      sourceType: 'content_revision',
      sourceId: item.id,
      dedupeBase: `review_requested:${item.id}:${item.version}`,
      actorId: item.createdBy,
    }),
    env,
  )
}

/** The author is asked to revise a draft. */
export async function notifyChangesRequested(item, env) {
  if (!item?.id || !item.createdBy) return null
  return notifySafely(
    async () => ({
      recipients: [item.createdBy],
      excludeAccountId: item.reviewedBy,
      category: 'action_point',
      kind: 'content_changes_requested',
      title: `Changes requested: ${plain(item.payload?.title || item.contentKey, 110)}`,
      body: plain(item.reviewNote, 300),
      scopeLabel: 'Content studio',
      actionUrl: item.id
        ? `/staff/content?item=${encodeURIComponent(item.id)}`
        : '/staff/content',
      actionLabel: 'Open the draft',
      sourceType: 'content_revision',
      sourceId: item.id,
      dedupeBase: `changes_requested:${item.id}:${item.version}`,
      actorId: item.reviewedBy,
    }),
    env,
  )
}

/** Owners of the actions in a meeting that has just been filed. */
export async function notifyMeetingFiled(meetingId, actorId, env) {
  const pool = getPool()
  if (!pool) return null
  try {
    const { rows } = await pool.query(
      `SELECT a.id, a.title, a.owner_account_id, a.due_on,
              m.title AS meeting_title, m.body_label
         FROM meeting_actions a JOIN meetings m ON m.id=a.meeting_id
        WHERE a.meeting_id=$1 AND m.status='filed' AND a.status='open'
          AND a.owner_account_id IS NOT NULL`,
      [meetingId],
    )
    const results = []
    for (const row of rows) {
      results.push(
        await dispatchNotification(
          {
            recipients: [row.owner_account_id],
            excludeAccountId: actorId,
            category: 'action_point',
            kind: 'meeting_action_assigned',
            title: `Action for you: ${plain(row.title, 130)}`,
            body: `From “${plain(row.meeting_title, 80)}”${
              row.due_on ? ` · due ${dateLabel(row.due_on)}` : ''
            }`,
            scopeLabel: row.body_label,
            actionUrl: '/meetings',
            actionLabel: 'Open meetings',
            sourceType: 'meeting_action',
            sourceId: row.id,
            dedupeBase: `meeting_action:${row.id}`,
            actorId,
          },
          env,
        ),
      )
    }
    return results
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: 'notification_dispatch_failed',
        source: 'meeting_filed',
        message: error.message,
      }),
    )
    return null
  }
}

export async function notifyClaimSubmitted(claim, actorId, env) {
  if (!claim?.id) return null
  return notifySafely(
    async () => ({
      recipients: await claimAdministratorIds(),
      excludeAccountId: claim.accountId,
      category: 'action_point',
      kind: 'role_claim_submitted',
      title: `Role claim to review: ${plain(claim.title, 120)}`,
      body: plain(claim.bodyLabel, 80),
      scopeLabel: 'Representation',
      actionUrl: '/role',
      actionLabel: 'Review claim',
      sourceType: 'role_claim',
      sourceId: claim.id,
      dedupeBase: `role_claim_submitted:${claim.id}`,
      actorId,
    }),
    env,
  )
}

export async function notifyClaimDecision(claim, decision, actorId, env) {
  const returned = decision === 'returned'
  const denied = decision === 'denied'
  if (!claim?.id || !claim.accountId) return null
  return notifySafely(
    async () => ({
      recipients: [claim.accountId],
      excludeAccountId: actorId,
      category: 'action_point',
      priority: returned ? 'urgent' : 'normal',
      kind: denied
        ? 'role_claim_denied'
        : returned
          ? 'role_claim_returned'
          : 'role_claim_confirmed',
      title: denied
        ? `Your role claim was denied: ${plain(claim.title, 100)}`
        : returned
          ? `Your role claim needs changes: ${plain(claim.title, 100)}`
          : `Your role is confirmed: ${plain(claim.title, 100)}`,
      body:
        returned || denied
          ? plain(claim.returnNote, 300)
          : plain(claim.bodyLabel, 80),
      scopeLabel: 'Representation',
      actionUrl: '/role',
      actionLabel: returned ? 'Update your claim' : 'View your role',
      sourceType: 'role_claim',
      sourceId: claim.id,
      // A claim can be returned again when the note changes. Confirming happens once.
      dedupeBase: denied
        ? `role_claim_denied:${claim.id}`
        : returned
          ? `role_claim_returned:${claim.id}:${plain(claim.returnNote, 80)}`
          : `role_claim_confirmed:${claim.id}`,
      actorId,
    }),
    env,
  )
}

/** A selection round just opened for applications. */
export async function notifySelectionOpened(round, actorId, env) {
  if (!round?.id) return null
  return notifySafely(
    async () => ({
      recipients: await verifiedMemberIds(),
      excludeAccountId: actorId,
      category: 'deadline',
      kind: 'selection_opened',
      title: `Applications open: ${plain(round.role_title || round.roleTitle, 120)}`,
      body: plain(round.eligibility, 200),
      scopeLabel: round.body_label || round.bodyLabel,
      actionUrl: '/gct/selections',
      actionLabel: 'See the selection',
      sourceType: 'selection_round',
      sourceId: round.id,
      dedupeBase: `selection_open:${round.id}`,
      actorId,
      expiresAt: round.closes_on || round.closesOn || null,
    }),
    env,
  )
}

export async function notifyTaskAssigned(task, actorId, env) {
  if (!task?.ownerId) return null
  return notifySafely(
    async () => ({
      recipients: [task.ownerId],
      excludeAccountId: actorId,
      category: 'action_point',
      kind: 'task_assigned',
      title: `Task for you: ${plain(task.title, 130)}`,
      body: task.dueAt ? `Due ${dateLabel(task.dueAt)}` : 'No due date yet.',
      scopeLabel: task.bodyName || 'Work & follow-up',
      actionUrl: '/work',
      actionLabel: 'Open your tasks',
      sourceType: 'platform_task',
      sourceId: task.id,
      dedupeBase: `task_assigned:${task.id}:${task.ownerId}`,
      actorId,
    }),
    env,
  )
}

const STAGE_COPY = {
  consultation: 'is open for your input',
  decision: 'is ready for a decision',
  voting: 'is open for voting',
}

/** A decision moved to a stage where body members are asked to act. */
export async function notifyDecisionStage(decision, actorId, env) {
  const copy = STAGE_COPY[decision?.stage]
  if (!copy) return null
  const snap = decision.process === 'snap'
  return notifySafely(
    async () => ({
      recipients: await bodyParticipantIds(decision.bodyId),
      excludeAccountId: actorId,
      category: 'deadline',
      priority: snap ? 'urgent' : 'normal',
      kind: 'decision_stage',
      title: `${plain(decision.title, 110)} ${copy}`,
      body: decision.deadlineAt
        ? `Closes ${dateLabel(decision.deadlineAt)}${snap ? ' · fast-track' : ''}`
        : '',
      scopeLabel: decision.bodyName || 'Decisions',
      actionUrl: `/council/${decision.id}`,
      actionLabel: 'Open the decision',
      sourceType: 'platform_decision',
      sourceId: decision.id,
      dedupeBase: `decision_stage:${decision.id}:${decision.stage}:${decision.version ?? ''}`,
      actorId,
      expiresAt: decision.deadlineAt || null,
    }),
    env,
  )
}
