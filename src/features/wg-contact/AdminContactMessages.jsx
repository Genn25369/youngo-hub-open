// Admin view of working-group contact messages. Messages of mandate holders
// show only group, date and state until the mandate holder grants access.
import { useId, useState } from 'react'
import { apiPost, useApi } from '../../lib/api.js'
import { Button, Section } from '../../components/ui.jsx'

const STATE_TEXT = {
  none: 'Protected · permission needed',
  pending: 'Protected · waiting for the mandate holder',
  denied: 'Protected · permission denied',
  revoked: 'Protected · permission revoked',
  expired: 'Protected · permission expired',
  granted: 'Protected · permission granted',
}

function when(value) {
  try {
    return new Date(value).toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

function AccessForm({ item, onDone, onCancel }) {
  const id = useId()
  const [reason, setReason] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    if (reason.trim().length < 5) {
      setError('Give a short reason (at least 5 characters).')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await apiPost(
        `/member/admin/wg-contact-messages/${item.id}/access-requests`,
        { reason: reason.trim() },
      )
      onDone()
    } catch (failure) {
      setError(failure.message || 'The request was not sent.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="stack wgContactForm" onSubmit={submit} noValidate>
      <label className="field">
        <span>Why do you need to read this message?</span>
        <textarea
          className="input"
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-describedby={`${id}-help`}
        />
        <span className="metaMuted" id={`${id}-help`}>
          The mandate holder sees your name and this reason. They get a Hub
          notification; no email is sent.
        </span>
      </label>
      <div role="alert" aria-live="assertive">
        {error && <p className="fieldError">{error}</p>}
      </div>
      <div className="detailActions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Sending…' : 'Send permission request'}
        </button>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function AdminMessage({ item, onChanged }) {
  const [asking, setAsking] = useState(false)
  const state = item.protected ? item.access?.state || 'none' : null
  const readable = !item.protected || state === 'granted'
  const canAsk =
    item.protected && ['none', 'denied', 'revoked', 'expired'].includes(state)
  return (
    <li className="card cardTight adminContactItem">
      <p className="wgContactHistoryHead">
        <strong>{item.workingGroup?.name || item.workingGroup?.slug}</strong>
        <span
          className={`chip ${item.protected ? 'adminContactProtected' : ''}`}
        >
          {item.protected ? STATE_TEXT[state] || STATE_TEXT.none : 'Readable'}
        </span>
      </p>
      <p className="metaMuted">{when(item.createdAt)}</p>
      {readable ? (
        <>
          <p className="wgContactHistoryHead">
            <strong>{item.subject}</strong>
          </p>
          <p className="metaMuted">
            {item.kind === 'request' ? 'Request' : 'Message'} from{' '}
            {item.from?.name || 'a member'}
          </p>
          <p className="cpContactBody">{item.body}</p>
          {item.reply && (
            <blockquote className="wgContactReply">
              <p className="metaMuted">{item.reply.byName} replied</p>
              <p>{item.reply.body}</p>
            </blockquote>
          )}
          {item.protected && item.access?.expiresAt && (
            <p className="metaMuted">
              Access ends {when(item.access.expiresAt)}.
            </p>
          )}
        </>
      ) : (
        <p className="meta">
          A mandate holder is involved
          {item.protectedBecause === 'contact_points'
            ? ' as a contact point of this group'
            : ' as the sender'}
          . Subject and text stay hidden until they grant permission.
        </p>
      )}
      {canAsk && !asking && (
        <div className="detailActions">
          <Button sm onClick={() => setAsking(true)}>
            Ask permission
          </Button>
        </div>
      )}
      {asking && (
        <AccessForm
          item={item}
          onCancel={() => setAsking(false)}
          onDone={() => {
            setAsking(false)
            onChanged()
          }}
        />
      )}
    </li>
  )
}

export function AdminContactMessages() {
  const query = useApi('/member/admin/wg-contact-messages')
  const items = query.data?.items || []
  return (
    <div id="wg-contact-messages">
      <Section
        label="Working-group contact messages"
        action={<span>{items.length}</span>}
      >
        <p className="metaMuted">
          Messages members sent to working-group contact points. Messages of
          mandate holders are protected: you see the group and date, and can ask
          the mandate holder for permission. Each read is recorded in the audit
          trail.
        </p>
        {query.loading ? (
          <p className="metaMuted" role="status">
            Loading messages…
          </p>
        ) : query.error ? (
          <p className="fieldError" role="alert">
            {query.error}
          </p>
        ) : items.length ? (
          <ul className="cpContactList">
            {items.map((item) => (
              <AdminMessage key={item.id} item={item} onChanged={query.retry} />
            ))}
          </ul>
        ) : (
          <p className="metaMuted">No contact messages yet.</p>
        )}
      </Section>
    </div>
  )
}
