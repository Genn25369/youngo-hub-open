// The first thing a member sees on a working-group page: who the Contact
// Points are, and a way to message them through the Hub. Messages stay in
// the Hub (in-app notification to the Contact Points); no email address is
// shown or used.
import { useEffect, useId, useRef, useState } from 'react'
import { apiPost, useApi } from '../lib/api.js'
import { A, Button } from './ui.jsx'
import { MemberAvatar } from './MemberAvatar.jsx'
import {
  CONTACT_REQUEST_KINDS,
  CONTACT_REQUEST_LIMITS,
  CONTACT_REQUEST_STATUS_LABELS,
  validateContactRequest,
} from '../../shared/wgContactRequests.js'
import {
  TbInbox as Inbox,
  TbMessageCircle as MessageCircle,
  TbSend as Send,
  TbUserQuestion as UserQuestion,
  TbUserStar as UserStar,
} from 'react-icons/tb'

const EMPTY_FORM = { kind: 'message', subject: '', body: '' }

function newRequestId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function waitText(seconds) {
  if (!seconds) return ''
  const minutes = Math.ceil(seconds / 60)
  return minutes <= 1
    ? ' Try again in a minute.'
    : ` Try again in ${minutes} minutes.`
}

function shortDate(value) {
  try {
    return new Date(value).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
    })
  } catch {
    return ''
  }
}

function ContactForm({ slug, groupName, initialKind, onSent, onCancel }) {
  const id = useId()
  const [form, setForm] = useState({ ...EMPTY_FORM, kind: initialKind })
  const [fields, setFields] = useState({})
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  // One id per message: a retried or double-tapped send stores it only once.
  const requestId = useRef(newRequestId())
  const subjectRef = useRef(null)
  useEffect(() => subjectRef.current?.focus(), [])
  const set = (key) => (event) => {
    setForm((previous) => ({ ...previous, [key]: event.target.value }))
    setFields((previous) => ({ ...previous, [key]: undefined }))
    setError(null)
  }

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    const checked = validateContactRequest({
      ...form,
      clientRequestId: requestId.current,
    })
    if (checked.fields) {
      setFields(checked.fields)
      setError('Please check the highlighted fields.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await apiPost(
        `/member/wg/${encodeURIComponent(slug)}/contact-requests`,
        checked.value,
      )
      onSent(result.item)
    } catch (failure) {
      // Keep what the member typed; only say what went wrong.
      setFields(failure.fields || {})
      setError(
        failure.status === 429
          ? `${failure.message}${waitText(failure.retryAfter)}`
          : failure.message || 'Your message was not sent. Please try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="wgContactForm stack"
      onSubmit={submit}
      noValidate
      aria-labelledby={`${id}-title`}
    >
      <h3 id={`${id}-title`} className="wgContactFormTitle">
        Write to the {groupName} contact points
      </h3>
      <fieldset className="wgContactKinds">
        <legend>What are you sending?</legend>
        {CONTACT_REQUEST_KINDS.map((kind) => (
          <label key={kind.value} className="wgContactKind">
            <input
              type="radio"
              name={`${id}-kind`}
              value={kind.value}
              checked={form.kind === kind.value}
              onChange={set('kind')}
            />
            <span>
              <strong>{kind.label}</strong>
              <span className="metaMuted">{kind.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="field">
        <span>Subject</span>
        <input
          ref={subjectRef}
          className="input"
          type="text"
          maxLength={CONTACT_REQUEST_LIMITS.subjectMax}
          value={form.subject}
          onChange={set('subject')}
          aria-invalid={Boolean(fields.subject)}
          aria-describedby={fields.subject ? `${id}-subject-error` : undefined}
        />
        {fields.subject && (
          <span className="fieldError" id={`${id}-subject-error`}>
            {fields.subject}
          </span>
        )}
      </label>
      <label className="field">
        <span>{form.kind === 'request' ? 'Your request' : 'Your message'}</span>
        <textarea
          className="input"
          rows={5}
          maxLength={CONTACT_REQUEST_LIMITS.bodyMax}
          value={form.body}
          onChange={set('body')}
          aria-invalid={Boolean(fields.body)}
          aria-describedby={`${id}-body-help${fields.body ? ` ${id}-body-error` : ''}`}
        />
        <span className="metaMuted" id={`${id}-body-help`}>
          {form.body.length}/{CONTACT_REQUEST_LIMITS.bodyMax} characters
        </span>
        {fields.body && (
          <span className="fieldError" id={`${id}-body-error`}>
            {fields.body}
          </span>
        )}
      </label>
      <p className="metaMuted wgContactPrivacy">
        Only this group’s contact points can read it. They get a Hub
        notification with your name and subject. No email is sent and your email
        address is not shared.
      </p>
      <div role="alert" aria-live="assertive" className="wgContactError">
        {error && <p className="fieldError">{error}</p>}
      </div>
      <div className="detailActions wgContactFormActions">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy}
          aria-disabled={busy}
        >
          <Send size={17} strokeWidth={1.75} aria-hidden />
          {busy
            ? 'Sending…'
            : form.kind === 'request'
              ? 'Send request'
              : 'Send message'}
        </button>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function OwnRequests({ query }) {
  const items = query.data?.items || []
  if (!items.length) return null
  return (
    <details className="wgContactHistory">
      <summary>Your messages to this group ({items.length})</summary>
      <ul className="wgContactHistoryList">
        {items.map((item) => (
          <li key={item.id} className="wgContactHistoryItem">
            <p className="wgContactHistoryHead">
              <strong>{item.subject}</strong>
              <span className={`chip wgContactStatus is-${item.status}`}>
                {CONTACT_REQUEST_STATUS_LABELS[item.status] || item.status}
              </span>
            </p>
            <p className="metaMuted">
              {item.kind === 'request' ? 'Request' : 'Message'} ·{' '}
              {shortDate(item.createdAt)}
            </p>
            {item.reply && (
              <blockquote className="wgContactReply">
                <p className="metaMuted">
                  {item.reply.byName} replied {shortDate(item.reply.at)}
                </p>
                <p>{item.reply.body}</p>
              </blockquote>
            )}
          </li>
        ))}
      </ul>
    </details>
  )
}

export function GroupContactPoints({ slug, groupName }) {
  const headingId = useId()
  const query = useApi(
    `/member/wg/${encodeURIComponent(slug)}/contact-points`,
    [slug],
  )
  const mine = useApi(
    `/member/wg/${encodeURIComponent(slug)}/contact-requests/mine`,
    [slug],
  )
  const [formKind, setFormKind] = useState(null)
  const [sent, setSent] = useState(null)
  const statusRef = useRef(null)
  const items = query.data?.items || []
  const viewer = query.data?.viewer || {}

  const open = (kind) => {
    setSent(null)
    setFormKind(kind)
  }
  const onSent = (item) => {
    setFormKind(null)
    setSent(item)
    mine.retry()
    // Move focus to the confirmation so screen readers hear it.
    setTimeout(() => statusRef.current?.focus(), 0)
  }

  return (
    <section
      id="wg-contact"
      className="card wgContactCard wgAnchorSection"
      aria-labelledby={headingId}
    >
      <div className="wgContactHead">
        <span className="iconTile" aria-hidden="true">
          <UserStar size={20} strokeWidth={1.75} />
        </span>
        <div>
          <h2 id={headingId} className="wgContactTitle">
            Contact points
          </h2>
        </div>
      </div>

      {query.loading ? (
        <p className="metaMuted" role="status">
          Loading contact points…
        </p>
      ) : query.error ? (
        <div className="wgContactNotice" role="alert">
          <p className="meta">Contact points could not be loaded.</p>
          <Button sm variant="ghost" onClick={query.retry}>
            Retry
          </Button>
        </div>
      ) : items.length ? (
        <ul
          className="wgContactList"
          aria-label={`${groupName} contact points`}
        >
          {items.map((person) => (
            <li key={person.id} className="wgContactPerson">
              <MemberAvatar person={person} size="md" />
              <span className="wgContactPersonText">
                <strong className="wgContactName">{person.displayName}</strong>
                <span className="wgContactRoleLine">
                  <span className={`chip wgContactRole is-${person.role}`}>
                    {person.roleLabel}
                  </span>
                  {person.pronouns && (
                    <span className="metaMuted">{person.pronouns}</span>
                  )}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="wgContactNotice">
          <UserQuestion size={18} strokeWidth={1.75} aria-hidden />
          <p className="meta">
            No contact point is assigned yet. Until then, ask one of{' '}
            <A href="/directory" className="inlineLink">
              YOUNGO’s general contacts
            </A>
            .
          </p>
        </div>
      )}

      {!query.loading && !query.error && viewer.isContactPoint && (
        <div className="detailActions wgContactActions">
          <A href={`/cp/${slug}#contact-requests`} className="btn btn-primary">
            <Inbox size={18} strokeWidth={1.75} aria-hidden />
            You’re a contact point · Read messages
          </A>
        </div>
      )}

      {!query.loading && !query.error && viewer.canMessage && !formKind && (
        <div className="detailActions wgContactActions">
          <Button
            variant="primary"
            aria-label="Message contact points"
            onClick={() => open('message')}
          >
            <MessageCircle size={18} strokeWidth={1.75} aria-hidden />
            Message
          </Button>
          <Button onClick={() => open('request')}>
            <Send size={18} strokeWidth={1.75} aria-hidden />
            Send a request
          </Button>
        </div>
      )}

      {formKind && (
        <ContactForm
          key={formKind}
          slug={slug}
          groupName={groupName}
          initialKind={formKind}
          onSent={onSent}
          onCancel={() => setFormKind(null)}
        />
      )}

      <div
        className="wgContactSent"
        role="status"
        aria-live="polite"
        tabIndex={-1}
        ref={statusRef}
      >
        {sent && (
          <p>
            <strong>Sent.</strong> The contact points have a Hub notification.
            Their reply will appear below and in your notifications.
          </p>
        )}
      </div>

      <OwnRequests query={mine} />
    </section>
  )
}
