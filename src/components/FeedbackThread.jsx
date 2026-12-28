// The reporter-facing conversation on an improvement ticket. Used by the
// review queue (staff view, with delivery status), My feedback and the emailed
// link for signed-out reporters.
import { useState } from 'react'
import { formatDateTime } from '../lib/dateTime.js'
import { TbExternalLink as ExternalLink } from 'react-icons/tb'

export const MESSAGE_LABEL = {
  reply: 'Reply',
  question: 'Question',
  answer: 'Answer',
  resolution: 'Done',
  decline: 'Won’t do',
}

const EMAIL_STATUS = {
  sent: 'Emailed',
  failed: 'Email failed',
  skipped: 'Email not sent',
  not_sent: '',
}

function deliveryText(message) {
  const parts = []
  if (message.deliveredInApp) parts.push('In the Hub')
  if (EMAIL_STATUS[message.emailStatus])
    parts.push(EMAIL_STATUS[message.emailStatus])
  return parts.join(' · ')
}

export function FeedbackThread({ messages, staffView = false }) {
  if (!messages?.length) return null
  return (
    <ol className="fbThread" aria-label="Conversation">
      {messages.map((message) => {
        const mine = staffView
          ? message.authorRole === 'staff'
          : message.authorRole === 'reporter'
        const author = staffView
          ? message.authorRole === 'staff'
            ? message.authorName || 'Team'
            : 'Reporter'
          : message.authorLabel ||
            (message.authorRole === 'staff' ? 'YOUNGO Hub team' : 'You')
        const delivery = staffView ? deliveryText(message) : ''
        return (
          <li
            key={message.id}
            className={`fbMsg ${mine ? 'fbMsg--out' : 'fbMsg--in'} fbMsg--${message.kind}`}
          >
            <p className="fbMsgMeta">
              <span className="fbMsgKind">
                {MESSAGE_LABEL[message.kind] || message.kind}
              </span>
              <span>{author}</span>
              <span>{formatDateTime(message.createdAt)}</span>
            </p>
            <p className="fbMsgBody">{message.body}</p>
            {message.linkUrl && (
              <a
                className="fbMsgLink"
                href={message.linkUrl}
                target="_blank"
                rel="noreferrer noopener"
              >
                <ExternalLink size={14} strokeWidth={1.75} aria-hidden />
                See the change
              </a>
            )}
            {delivery && (
              <p
                className={`fbMsgDelivery ${message.emailStatus === 'failed' ? 'isFailed' : ''}`}
              >
                {delivery}
                {message.emailStatus === 'failed' && message.emailError
                  ? ` (${message.emailError})`
                  : ''}
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** The reporter's answer or reply box. `onSend(body)` returns the updated ticket. */
export function ReporterReplyForm({ ticket, onSend }) {
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [sent, setSent] = useState(false)
  if (!ticket.canReply) return null
  const answering = Boolean(ticket.openQuestion)
  const submit = async (event) => {
    event.preventDefault()
    if (!body.trim()) return
    setSaving(true)
    setError(null)
    try {
      await onSend(body.trim())
      setBody('')
      setSent(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <form className="fbReplyForm" onSubmit={submit}>
      <label className="field">
        <span>{answering ? 'Your answer' : 'Reply to the team'}</span>
        <textarea
          className="input textarea"
          rows={3}
          maxLength={4000}
          value={body}
          onChange={(event) => {
            setBody(event.target.value)
            setSent(false)
          }}
          placeholder={
            answering
              ? 'Answer the question above. Links to documents help.'
              : 'Write back to the team.'
          }
        />
      </label>
      {error && (
        <p className="meta" role="alert" style={{ color: 'var(--danger)' }}>
          {error}
        </p>
      )}
      {sent && (
        <p className="meta" role="status">
          Sent. The team has been told.
        </p>
      )}
      <button
        type="submit"
        className="btn btn-primary"
        disabled={saving || !body.trim()}
      >
        {saving ? 'Sending…' : answering ? 'Send answer' : 'Send reply'}
      </button>
    </form>
  )
}
