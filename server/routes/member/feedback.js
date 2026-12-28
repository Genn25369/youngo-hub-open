// Feedback tickets: any signed-in account can report from any page or section;
// administrators and the Membership Team triage them in the improvement queue.
//
// Deliberately not behind requireVerified — a member stuck on the membership
// course is exactly the person who needs to tell the team they are blocked.
import { Router } from 'express'
import { requireAccount } from './guards.js'
import { recordAudit } from '../../lib/audit.js'
import {
  FEEDBACK_KINDS,
  FEEDBACK_SEVERITIES,
  FEEDBACK_STATUSES,
  SECTION_FEEDBACK_TYPES,
  addMessage,
  addTicketNote,
  attachGithubIssue,
  contactSummary,
  createTicket,
  getTicket,
  listMessages,
  reporterView,
  resolveTicketId,
  setMessageDelivery,
  statusCounts,
  isSectionFeedback,
  listAssignees,
  listMyTickets,
  listTicketPages,
  listTickets,
  normalizeSectionFeedback,
  normalizeTicketInput,
  submitterTicket,
  updateTicket,
} from '../../lib/feedback.js'
import { createGithubIssue } from '../../lib/githubIssues.js'
import { notifyFeedbackTicket } from '../../lib/notifications/triggers.js'
import { createRateLimiter } from '../../lib/rateLimit.js'
import {
  STAFF_MESSAGE_KINDS,
  TICKET_STATUSES,
} from '../../../shared/sectionFeedback.js'
import { buildAgentPrompt } from '../../../shared/feedbackPrompt.js'
import {
  deliverStaffMessage,
  notifyStaffOfReporterMessage,
} from '../../lib/feedbackDelivery.js'

export const router = Router()

const submitLimit = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 20 })
const replyLimit = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 30 })

export function canTriage(account) {
  return (
    account.role === 'admin' ||
    account.access?.teamRoles?.includes('membership_team')
  )
}

function forbidden(res) {
  return res.status(403).json({
    error: {
      code: 'forbidden',
      message: 'Improvement tickets are for admins and the Membership Team.',
    },
  })
}

function validationError(res, error) {
  return res
    .status(400)
    .json({ error: { code: 'validation', message: error.message } })
}

function notFound(res) {
  return res
    .status(404)
    .json({ error: { code: 'not_found', message: 'Ticket not found.' } })
}

/**
 * Everything that happens after a ticket is saved. Each step is best effort:
 * the ticket already exists, and a notification or GitHub outage must never
 * lose a submitter's report.
 */
export async function afterTicketCreated(ticket, account, requestId) {
  await recordAudit({
    actorId: account?.id || null,
    action: 'feedback.submitted',
    targetType: 'feedback_ticket',
    targetId: ticket.id,
    after: {
      ref: ticket.ref,
      kind: ticket.kind,
      pageId: ticket.pageId,
      sectionId: ticket.sectionId,
      source: ticket.source,
    },
    requestId,
  }).catch((error) => console.warn('feedback audit failed:', error.message))
  await notifyFeedbackTicket(ticket, account?.id)
  const issueUrl = await createGithubIssue(ticket, account)
  if (issueUrl) await attachGithubIssue(ticket.id, issueUrl)
}

router.get('/feedback/options', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  res.json({
    kinds: FEEDBACK_KINDS,
    severities: FEEDBACK_SEVERITIES,
    types: SECTION_FEEDBACK_TYPES,
    statuses: TICKET_STATUSES,
    canTriage: canTriage(account),
  })
})

router.get('/feedback/mine', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  res.json({ items: await listMyTickets(account.id) })
})

/** One of the caller's own tickets, or null. Never someone else's. */
async function ownTicket(account, idOrRef) {
  const id = await resolveTicketId(idOrRef)
  if (!id) return null
  const ticket = await getTicket(id)
  if (!ticket || String(ticket.reporterAccountId) !== String(account.id))
    return null
  return ticket
}

router.get('/feedback/mine/:id', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  const ticket = await ownTicket(account, req.params.id)
  if (!ticket) return notFound(res)
  res.json({
    item: reporterView(ticket, await listMessages(ticket.id)),
  })
})

/**
 * The reporter writes back. Allowed once the team has written to them and
 * while the ticket is open; answering a question moves it back to triaged.
 */
router.post('/feedback/mine/:id/messages', replyLimit, async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  const ticket = await ownTicket(account, req.params.id)
  if (!ticket) return notFound(res)
  const result = await reporterReply(ticket, req.body?.body, {
    actorId: account.id,
    requestId: req.requestId,
  })
  if (result.error)
    return res.status(result.status).json({ error: result.error })
  res.status(201).json({ item: result.item })
})

/** Shared by the signed-in reporter route and the emailed-link route. */
export async function reporterReply(ticket, body, { actorId, requestId }) {
  const view = reporterView(ticket, await listMessages(ticket.id))
  if (!view.canReply) {
    return {
      status: 409,
      error: {
        code: 'closed',
        message:
          'This ticket is closed or has no reply from the team yet. Send new feedback from the page instead.',
      },
    }
  }
  let message
  try {
    message = await addMessage(ticket.id, {
      authorRole: 'reporter',
      kind: ticket.status === 'needs_info' ? 'answer' : 'reply',
      authorAccountId: actorId || null,
      body,
    })
  } catch (error) {
    return {
      status: 400,
      error: { code: 'validation', message: error.message },
    }
  }
  if (!message) return { status: 404, error: { code: 'not_found' } }
  await notifyStaffOfReporterMessage(ticket, message)
  await recordAudit({
    actorId: actorId || null,
    action: 'feedback.reporter_message',
    targetType: 'feedback_ticket',
    targetId: ticket.id,
    after: { kind: message.kind },
    requestId,
  }).catch(() => {})
  const fresh = await getTicket(ticket.id)
  return { item: reporterView(fresh, await listMessages(ticket.id)) }
}

router.get('/feedback/assignees', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!canTriage(account)) return forbidden(res)
  res.json({ items: await listAssignees() })
})

router.post('/feedback', submitLimit, async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  let input
  try {
    input = isSectionFeedback(req.body)
      ? normalizeSectionFeedback(req.body)
      : normalizeTicketInput(req.body)
  } catch (error) {
    return validationError(res, error)
  }
  const ticket = await createTicket(input, account.id)
  await afterTicketCreated(ticket, account, req.requestId)
  res.status(201).json({ item: submitterTicket(ticket) })
})

router.get('/feedback', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!canTriage(account)) return forbidden(res)
  const [items, pages, assignees, counts] = await Promise.all([
    listTickets({
      status: req.query.status,
      kind: req.query.kind,
      page: req.query.page,
      assignee: req.query.assignee === 'me' ? account.id : req.query.assignee,
      limit: req.query.limit,
    }),
    listTicketPages(),
    listAssignees(),
    statusCounts(),
  ])
  res.json({
    items,
    pages,
    assignees,
    counts,
    me: account.id,
    statuses: TICKET_STATUSES,
    kinds: [...SECTION_FEEDBACK_TYPES, ...FEEDBACK_KINDS].filter(
      (kind, index, all) =>
        all.findIndex((item) => item.value === kind.value) === index,
    ),
    storedStatuses: FEEDBACK_STATUSES,
  })
})

router.get('/feedback/:id', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!canTriage(account)) return forbidden(res)
  const id = await resolveTicketId(req.params.id)
  const item = id ? await getTicket(id) : null
  if (!item) return notFound(res)
  res.json({ item })
})

/** The "Copy agent prompt" markdown, for agents that cannot build it themselves. */
router.get('/feedback/:id/prompt', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!canTriage(account)) return forbidden(res)
  const id = await resolveTicketId(req.params.id)
  const item = id ? await getTicket(id) : null
  if (!item) return notFound(res)
  res.json({ ref: item.ref, markdown: buildAgentPrompt(item) })
})

router.patch('/feedback/:id', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!canTriage(account)) return forbidden(res)
  let item
  try {
    const id = await resolveTicketId(req.params.id)
    if (!id) return notFound(res)
    item = await updateTicket(id, {
      status: req.body?.status,
      triageNote: req.body?.triageNote,
      assigneeId:
        req.body && 'assigneeId' in req.body ? req.body.assigneeId : undefined,
    })
  } catch (error) {
    return validationError(res, error)
  }
  if (!item) return notFound(res)
  await recordAudit({
    actorId: account.id,
    action: 'feedback.triaged',
    targetType: 'feedback_ticket',
    targetId: item.id,
    after: { status: item.status, assigneeAccountId: item.assigneeAccountId },
    requestId: req.requestId,
  })
  res.json({ item })
})

router.post('/feedback/:id/notes', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!canTriage(account)) return forbidden(res)
  let item
  try {
    const id = await resolveTicketId(req.params.id)
    if (!id) return notFound(res)
    item = await addTicketNote(id, account.id, req.body?.body)
  } catch (error) {
    return validationError(res, error)
  }
  if (!item) return notFound(res)
  await recordAudit({
    actorId: account.id,
    action: 'feedback.noted',
    targetType: 'feedback_ticket',
    targetId: item.id,
    requestId: req.requestId,
  })
  res.status(201).json({ item })
})

/**
 * A message from the team to the reporter: a reply, a clarification question
 * (ticket -> Needs info), the "what changed" note sent with Done, or the
 * explanation sent with Won't do. Only for reporters who allowed contact.
 * This is the only path that messages a reporter, and it runs only when a
 * staff member presses the button (or a staff agent calls the MCP tool).
 */
router.post('/feedback/:id/messages', replyLimit, async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!canTriage(account)) return forbidden(res)
  const id = await resolveTicketId(req.params.id)
  const ticket = id ? await getTicket(id) : null
  if (!ticket) return notFound(res)
  const kind = String(req.body?.kind || 'reply')
  if (!STAFF_MESSAGE_KINDS.includes(kind)) {
    return validationError(res, new Error('Invalid message type.'))
  }
  const contact = contactSummary(ticket)
  if (!contact.canContact) {
    return res.status(409).json({
      error: {
        code: 'no_contact',
        message: contact.contactBlockedReason,
      },
    })
  }
  let message
  try {
    message = await addMessage(ticket.id, {
      authorRole: 'staff',
      kind,
      authorAccountId: account.id,
      body: req.body?.body,
      linkUrl: req.body?.linkUrl,
    })
  } catch (error) {
    return validationError(res, error)
  }
  if (!message) return notFound(res)
  const delivery = await deliverStaffMessage(ticket, message)
  await setMessageDelivery(message.id, {
    deliveredInApp: delivery.inApp,
    emailStatus: delivery.email,
    emailError: delivery.emailError,
  })
  await recordAudit({
    actorId: account.id,
    action: 'feedback.messaged',
    targetType: 'feedback_ticket',
    targetId: ticket.id,
    after: { kind, inApp: delivery.inApp, email: delivery.email },
    requestId: req.requestId,
  })
  res.status(201).json({ item: await getTicket(ticket.id), delivery })
})
