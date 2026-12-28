// Delivering the reporter-facing thread of an improvement ticket.
//
// Staff messages reach the reporter only when a staff member presses a button
// (or a staff agent calls the matching MCP tool): in the Hub inbox for
// signed-in reporters, and by email through the Hub sender. Nothing here runs
// on deploy, on a schedule, or for tickets without "OK to contact".
import { appOrigin } from './config.js'
import { contactSummary, reporterToken } from './feedback.js'
import { emailConfigured } from './notifications/config.js'
import { dispatchNotification } from './notifications/dispatcher.js'
import { sendTemplatedEmail } from './notifications/transport.js'
import { administratorIds } from './notifications/triggers.js'

let sendEmail = sendTemplatedEmail

/** Tests swap the SMTP sender for a recorder. */
export function setFeedbackMailerForTests(fn) {
  sendEmail = fn || sendTemplatedEmail
}

function plain(value, max = 200) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

const IN_APP_TITLE = {
  reply: 'The team replied to your feedback',
  question: 'The team has a question about your feedback',
  resolution: 'Your feedback is done',
  decline: 'An update on your feedback',
}

export function reporterLink(ticket, env = process.env) {
  const origin = appOrigin(env)
  if (ticket.reporterAccountId) {
    return `${origin}/feedback?ticket=${encodeURIComponent(ticket.id)}`
  }
  return `${origin}/feedback/t/${reporterToken(ticket, env)}`
}

export function where(ticket) {
  return [ticket.pageTitle, ticket.sectionTitle].filter(Boolean).join(' › ')
}

/** The email a staff message produces, for sending and for previews. */
export function feedbackEmail(ticket, message, env = process.env) {
  return {
    to: ticket.reporterEmail,
    templateKey: 'feedback-update',
    data: {
      ref: ticket.ref,
      kind: message.kind,
      message: message.body,
      linkUrl: message.linkUrl,
      where: where(ticket),
      original: ticket.body || ticket.title,
      recipientName: ticket.reporterName
        ? String(ticket.reporterName).split(/\s+/)[0]
        : null,
      actionUrl: reporterLink(ticket, env),
      actionLabel:
        message.kind === 'question'
          ? 'Answer the question'
          : 'View the conversation',
    },
  }
}

/**
 * Send one staff message to the reporter. Returns what happened so the
 * interface can say it: `{ inApp, email, emailError }`.
 */
export async function deliverStaffMessage(ticket, message, env = process.env) {
  const result = { inApp: false, email: 'not_sent', emailError: null }
  const contact = contactSummary(ticket)
  if (!contact.canContact) return result
  if (ticket.reporterAccountId) {
    try {
      const fanout = await dispatchNotification(
        {
          recipients: [ticket.reporterAccountId],
          category: 'action_point',
          kind: `feedback_${message.kind}`,
          title: `${IN_APP_TITLE[message.kind] || 'Update on your feedback'} (${ticket.ref})`,
          body: plain(message.body, 180),
          scopeLabel: 'Your feedback',
          actionUrl: `/feedback?ticket=${encodeURIComponent(ticket.id)}`,
          actionLabel:
            message.kind === 'question' ? 'Answer' : 'Open conversation',
          sourceType: 'feedback_ticket',
          sourceId: ticket.id,
          dedupeBase: `feedback_message:${message.id}`,
          actorId: message.authorAccountId || null,
          channels: { push: false, email: false },
        },
        env,
      )
      result.inApp = fanout.created > 0
    } catch (error) {
      console.warn('feedback in-app delivery failed:', error.message)
    }
  }
  if (!ticket.reporterEmail) return result
  if (!emailConfigured(env)) {
    result.email = 'skipped'
    result.emailError = 'Email is not configured on this server.'
    return result
  }
  try {
    await sendEmail({ ...feedbackEmail(ticket, message, env), env })
    result.email = 'sent'
  } catch (error) {
    result.email = 'failed'
    result.emailError = String(error.code || error.message || 'send failed')
    console.warn(
      JSON.stringify({
        event: 'feedback_email_failed',
        ticket: ticket.ref,
        code: error.code || null,
      }),
    )
  }
  return result
}

/**
 * The reporter wrote back: tell the assignee, or every administrator when
 * nobody is assigned. In-app only.
 */
export async function notifyStaffOfReporterMessage(
  ticket,
  message,
  env = process.env,
) {
  try {
    const recipients = ticket.assigneeAccountId
      ? [ticket.assigneeAccountId]
      : await administratorIds()
    return await dispatchNotification(
      {
        recipients,
        excludeAccountId: ticket.reporterAccountId || null,
        category: 'action_point',
        kind:
          message.kind === 'answer'
            ? 'feedback_ticket_answered'
            : 'feedback_ticket_reply',
        title: `${ticket.ref}: ${message.kind === 'answer' ? 'the reporter answered your question' : 'the reporter replied'}`,
        body: plain(message.body, 160),
        scopeLabel: 'Improvement tickets',
        actionUrl: `/staff/review?ticket=${encodeURIComponent(ticket.id)}`,
        actionLabel: 'Open ticket',
        sourceType: 'feedback_ticket',
        sourceId: ticket.id,
        dedupeBase: `feedback_message:${message.id}`,
        actorId: ticket.reporterAccountId || null,
        channels: { push: false, email: false },
      },
      env,
    )
  } catch (error) {
    console.warn('feedback staff notification failed:', error.message)
    return null
  }
}
