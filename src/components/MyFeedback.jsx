import { useEffect, useRef } from 'react'
import { formatDateTime } from '../lib/dateTime.js'
import { apiPost, useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import { A, Async, Button, Empty, Section } from './ui.jsx'
import { FeedbackThread, ReporterReplyForm } from './FeedbackThread.jsx'
import { TbMessagePlus as MessageSquarePlus } from 'react-icons/tb'

export const REPORTER_KIND_LABEL = {
  improvement: 'Improvement',
  outdated: 'Outdated info',
  missing_content: 'Missing content',
  bug: 'Broken',
  ui_ux: 'Design / usability',
  feature: 'Idea',
  blocker: 'Blocker',
  content: 'Content',
  other: 'Other',
}

// What the person who sent the feedback reads. "Needs info" is phrased as
// something they can act on.
export const REPORTER_STATUS = {
  new: { label: 'Received', chip: 'chip-neutral' },
  triaged: { label: 'Seen by the team', chip: 'chip-info' },
  in_progress: { label: 'In progress', chip: 'chip-accent' },
  needs_info: { label: 'Waiting for your answer', chip: 'chip-warn' },
  resolved: { label: 'Done', chip: 'chip-live' },
  declined: { label: 'Won’t do', chip: 'chip-neutral' },
}

/** One ticket as its reporter sees it: their text, the thread, and a reply box. */
export function ReporterTicket({ ticket, onSend, highlight = false }) {
  const ref = useRef(null)
  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView?.({ block: 'start' })
  }, [highlight])
  const status = REPORTER_STATUS[ticket.status] || {
    label: ticket.status,
    chip: 'chip-neutral',
  }
  const where = ticket.sectionTitle
    ? `${ticket.pageTitle} › ${ticket.sectionTitle}`
    : ticket.pageTitle || ticket.pagePath || ''
  return (
    <article
      ref={ref}
      className={`card cardTight ticketCard reporterTicket ${highlight ? 'isTarget' : ''}`}
      id={`my-ticket-${ticket.id}`}
      data-ticket-ref={ticket.ref || undefined}
    >
      <div className="ticketHead">
        {ticket.ref && <span className="ticketRef">{ticket.ref}</span>}
        <span className={`chip ${status.chip}`}>{status.label}</span>
        <span className="chip chip-neutral">
          {REPORTER_KIND_LABEL[ticket.kind] || ticket.kind}
        </span>
      </div>
      <p className="ticketWhere">
        {where && <strong>{where}</strong>}
        {ticket.createdAt ? (
          <span className="metaMuted">
            {where ? ' · ' : ''}
            {formatDateTime(ticket.createdAt)}
          </span>
        ) : null}
      </p>
      <p className="ticketText">{ticket.body || ticket.title}</p>
      {ticket.openQuestion && (
        <div className="fbQuestionCallout" role="note">
          <p className="fbQuestionTitle">The team asked:</p>
          <p className="fbMsgBody">{ticket.openQuestion.body}</p>
        </div>
      )}
      <FeedbackThread
        messages={(ticket.messages || []).filter(
          (message) => message.id !== ticket.openQuestion?.id,
        )}
      />
      {onSend && <ReporterReplyForm ticket={ticket} onSend={onSend} />}
      {ticket.pagePath && (
        <A className="metaMuted fbPageLink" href={ticket.pagePath}>
          Open the page this is about
        </A>
      )}
    </article>
  )
}

/**
 * The signed-in member's feedback. `compact` (Profile) shows the latest three
 * and links to the full page at /feedback.
 */
export function MyFeedback({ compact = false, label = 'Your feedback' }) {
  const { account } = useAccount()
  const query = useApi('/member/feedback/mine', [account?.id])
  const target =
    typeof window === 'undefined'
      ? null
      : new URLSearchParams(window.location.search).get('ticket')

  const send = (ticket) => async (body) => {
    await apiPost(
      `/member/feedback/mine/${encodeURIComponent(ticket.id)}/messages`,
      { body },
    )
    query.retry()
  }

  return (
    <Section label={label} feedback={false}>
      <p className="metaMuted">
        Suggestions you sent with “Suggest an improvement”, what the team said,
        and where each one stands.
      </p>
      {query.data && !query.error && (
        <Button disabled={query.loading} onClick={query.retry}>
          Refresh feedback
        </Button>
      )}
      {query.loading && <p role="status">Loading your feedback…</p>}
      <Async query={query} skeletons={1}>
        {(data) => {
          const items = data.items || []
          const shown = compact ? items.slice(0, 3) : items
          return (
            <>
              {items.length === 0 && (
                <Empty
                  icon={MessageSquarePlus}
                  title="No reports yet"
                  body="Use “Suggest an improvement” on any page when something is wrong or missing."
                />
              )}
              <div className="stackSm">
                {shown.map((ticket) => (
                  <ReporterTicket
                    key={ticket.id}
                    ticket={ticket}
                    highlight={ticket.id === target}
                    onSend={compact ? null : send(ticket)}
                  />
                ))}
              </div>
              {compact && items.length > 0 && (
                <A className="btn btn-secondary" href="/feedback">
                  {items.length > 3
                    ? `All your feedback (${items.length})`
                    : 'Open your feedback'}
                </A>
              )}
            </>
          )
        }}
      </Async>
    </Section>
  )
}
