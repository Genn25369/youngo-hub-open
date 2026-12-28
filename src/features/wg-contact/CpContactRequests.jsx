// Contact Point inbox: messages and requests members sent to this group
// from the working-group page. Replies reach the member as a Hub
// notification; nothing is emailed.
import { useId, useState } from 'react'
import { apiPost, useApi } from '../../lib/api.js'
import { Button } from '../../components/ui.jsx'
import {
  CONTACT_REQUEST_LIMITS,
  CONTACT_REQUEST_STATUS_LABELS,
} from '../../../shared/wgContactRequests.js'
import { TbInbox as Inbox } from 'react-icons/tb'

function when(value) {
  try {
    return new Date(value).toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

function RequestItem({ slug, item, onChanged }) {
  const id = useId()
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const send = async (status) => {
    if (busy) return
    if (status === 'answered' && !reply.trim()) {
      setError('Write a reply first, or close it without a reply.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await apiPost(
        `/member/cp/${encodeURIComponent(slug)}/contact-requests/${item.id}/reply`,
        { body: reply.trim() || null, status },
      )
      setReply('')
      onChanged()
    } catch (failure) {
      setError(failure.message || 'The reply was not saved.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="card cardTight cpContactItem">
      <p className="wgContactHistoryHead">
        <strong>{item.subject}</strong>
        <span className={`chip wgContactStatus is-${item.status}`}>
          {CONTACT_REQUEST_STATUS_LABELS[item.status] || item.status}
        </span>
      </p>
      <p className="metaMuted">
        {item.kind === 'request' ? 'Request' : 'Message'} from{' '}
        {item.from?.name || 'a member'} · {when(item.createdAt)}
      </p>
      <p className="cpContactBody">{item.body}</p>
      {item.reply && (
        <blockquote className="wgContactReply">
          <p className="metaMuted">
            {item.reply.byName} replied {when(item.reply.at)}
          </p>
          <p>{item.reply.body}</p>
        </blockquote>
      )}
      {item.status !== 'closed' && item.reply && (
        <div className="detailActions">
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => send('closed')}
          >
            Close
          </Button>
        </div>
      )}
      {item.status !== 'closed' && !item.reply && (
        <div className="stack">
          <label className="field">
            <span>Reply (one reply per message)</span>
            <textarea
              className="input"
              rows={3}
              maxLength={CONTACT_REQUEST_LIMITS.replyMax}
              value={reply}
              onChange={(event) => setReply(event.target.value)}
              aria-describedby={`${id}-note`}
            />
            <span className="metaMuted" id={`${id}-note`}>
              {item.from?.name || 'The member'} gets a Hub notification. No
              email is sent.
            </span>
          </label>
          <div role="alert" aria-live="assertive">
            {error && <p className="fieldError">{error}</p>}
          </div>
          <div className="detailActions">
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => send('answered')}
            >
              {busy ? 'Saving…' : 'Send reply'}
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => send('closed')}
            >
              {reply.trim() ? 'Reply and close' : 'Close without reply'}
            </Button>
          </div>
        </div>
      )}
    </li>
  )
}

export function CpContactRequests({ slug }) {
  const headingId = useId()
  const query = useApi(
    `/member/cp/${encodeURIComponent(slug)}/contact-requests`,
    [slug],
  )
  const items = query.data?.items || []
  const open = items.filter((item) => item.status === 'open').length
  return (
    <section
      id="contact-requests"
      className="section cpContactRequests"
      aria-labelledby={headingId}
    >
      <h2 id={headingId} className="sectionHeading">
        <Inbox size={18} strokeWidth={1.75} aria-hidden /> Messages from members{' '}
        {open > 0 && <span className="chip">{open} open</span>}
      </h2>
      {query.loading ? (
        <p className="metaMuted" role="status">
          Loading messages…
        </p>
      ) : query.error ? (
        <div className="wgContactNotice" role="alert">
          <p className="meta">{query.error}</p>
          <Button sm variant="ghost" onClick={query.retry}>
            Retry
          </Button>
        </div>
      ) : items.length ? (
        <ul className="cpContactList">
          {items.map((item) => (
            <RequestItem
              key={item.id}
              slug={slug}
              item={item}
              onChanged={query.retry}
            />
          ))}
        </ul>
      ) : (
        <p className="metaMuted">
          No messages yet. Members can write to you from the group page.
        </p>
      )}
    </section>
  )
}
