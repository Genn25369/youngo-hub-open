import { formatDateTime } from '../lib/dateTime.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiGet, apiPatch, apiPost } from '../lib/api.js'
import {
  A,
  Button,
  Empty,
  ErrorCard,
  FilterPill,
  Section,
  Skeletons,
} from './ui.jsx'
import {
  TbMessagePlus as MessageSquarePlus,
  TbExternalLink as ExternalLink,
  TbBrandGoogleDrive as DriveIcon,
  TbLink as LinkIcon,
  TbMessageReply as ReplyIcon,
  TbHelpCircle as AskIcon,
  TbCircleCheck as DoneIcon,
  TbCircleX as DeclineIcon,
  TbRobot as PromptIcon,
  TbArrowUpRight as OpenIcon,
} from 'react-icons/tb'
import {
  FEEDBACK_LINK_KIND_LABEL,
  SECTION_FEEDBACK_TYPES,
  TICKET_STATUSES,
} from '../../shared/sectionFeedback.js'
import { buildAgentPrompt } from '../../shared/feedbackPrompt.js'
import { FeedbackThread } from './FeedbackThread.jsx'

const STATUS_FILTERS = [{ value: '', label: 'All' }, ...TICKET_STATUSES]

// Types the new form sends first, then the legacy report kinds so older
// tickets still filter and read properly.
const LEGACY_KINDS = [
  { value: 'bug', label: 'Broken (legacy)' },
  { value: 'ui_ux', label: 'Design / usability (legacy)' },
  { value: 'feature', label: 'Idea (legacy)' },
  { value: 'blocker', label: 'Blocker (legacy)' },
  { value: 'content', label: 'Content (legacy)' },
]
const KIND_OPTIONS = [...SECTION_FEEDBACK_TYPES, ...LEGACY_KINDS]
const KIND_LABEL = Object.fromEntries(
  KIND_OPTIONS.map((item) => [item.value, item.label]),
)
const STATUS_LABEL = Object.fromEntries(
  TICKET_STATUSES.map((item) => [item.value, item.label]),
)
const STATUS_CHIP = {
  new: 'chip-warn',
  triaged: 'chip-info',
  in_progress: 'chip-accent',
  needs_info: 'chip-warn',
  resolved: 'chip-live',
  declined: 'chip-neutral',
}

const CHANNEL_TEXT = {
  hub_and_email: 'in the Hub and by email',
  hub: 'in the Hub',
  email: 'by email',
}

function TicketLinks({ links }) {
  if (!links?.length) return null
  return (
    <ul className="ticketLinks" aria-label="Reference links">
      {links.map((link) => {
        const Icon = link.kind === 'drive' ? DriveIcon : LinkIcon
        return (
          <li key={link.url}>
            <a href={link.url} target="_blank" rel="noreferrer noopener">
              <Icon size={15} strokeWidth={1.75} aria-hidden />
              <span>
                {FEEDBACK_LINK_KIND_LABEL[link.kind] || 'Link'} · {link.host}
              </span>
              <ExternalLink size={13} strokeWidth={1.75} aria-hidden />
            </a>
          </li>
        )
      })}
    </ul>
  )
}

// What each composer does. `kind` is the message kind; `status` the status a
// silent close (no message) sets instead.
const COMPOSERS = {
  reply: {
    title: 'Reply to the reporter',
    field: 'Message',
    placeholder: 'Thanks for this. Here is what we are doing…',
    send: 'Send reply',
    required: true,
  },
  question: {
    title: 'Ask for clarification',
    field: 'Your question',
    placeholder: 'Which working group page were you looking at?',
    send: 'Send question',
    hint: 'The ticket moves to Needs info. Their answer moves it back to Triaged and notifies you.',
    required: true,
  },
  resolution: {
    title: 'Mark done',
    field: 'What changed',
    placeholder:
      'The Participation & learning page now shows paused channels and onboarding dates.',
    send: 'Mark done and notify',
    silent: 'Mark done without a message',
    status: 'resolved',
    link: true,
    required: true,
  },
  decline: {
    title: 'Won’t do',
    field: 'Explanation (optional)',
    placeholder: 'Thank you for the idea. We are not changing this because…',
    send: 'Send and close',
    silent: 'Close without a message',
    status: 'declined',
    required: false,
  },
}

function Composer({ mode, ticket, saving, onSend, onSilent, onCancel }) {
  const config = COMPOSERS[mode]
  const [body, setBody] = useState('')
  const [link, setLink] = useState('')
  const canContact = Boolean(ticket.canContact)
  const textRef = useRef(null)
  useEffect(() => {
    textRef.current?.focus?.()
  }, [mode])

  return (
    <form
      className={`fbComposer fbComposer--${mode}`}
      onSubmit={(event) => {
        event.preventDefault()
        if (!body.trim()) return
        onSend({ kind: mode, body: body.trim(), linkUrl: link.trim() })
      }}
      aria-label={config.title}
    >
      <p className="fbComposerTitle">{config.title}</p>
      {canContact ? (
        <>
          <label className="field">
            <span>{config.field}</span>
            <textarea
              ref={textRef}
              className="input textarea"
              rows={4}
              maxLength={4000}
              value={body}
              placeholder={config.placeholder}
              onChange={(event) => setBody(event.target.value)}
            />
          </label>
          {config.link && (
            <label className="field">
              <span>Link to the change (optional)</span>
              <input
                className="input"
                type="url"
                inputMode="url"
                placeholder="https://www.youngohub.org/groups/…"
                value={link}
                onChange={(event) => setLink(event.target.value)}
              />
            </label>
          )}
          <p className="metaMuted fbComposerHint">
            Goes to {ticket.reporterName || 'the reporter'}{' '}
            {CHANNEL_TEXT[ticket.contactChannel] || ''}. Nothing is sent until
            you press the button.
            {config.hint ? ` ${config.hint}` : ''}
          </p>
        </>
      ) : (
        <p className="metaMuted fbComposerHint">
          No message will be sent: the reporter cannot be contacted.
        </p>
      )}
      <div className="fbComposerActions">
        {canContact && (
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={saving || !body.trim()}
          >
            {saving ? 'Sending…' : config.send}
          </button>
        )}
        {config.silent && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={saving}
            onClick={() => onSilent(config.status)}
          >
            {canContact
              ? config.silent
              : mode === 'resolution'
                ? 'Mark done'
                : 'Mark won’t do'}
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onCancel}
          disabled={saving}
        >
          Cancel
        </button>
      </div>
    </form>
  )
}

/**
 * Copy text from a click. Safari only allows clipboard writes inside the
 * gesture, so a pending prompt is handed over as a promise when possible.
 */
async function copyText(textOrPromise) {
  if (
    typeof window !== 'undefined' &&
    window.ClipboardItem &&
    navigator.clipboard?.write &&
    typeof textOrPromise !== 'string'
  ) {
    await navigator.clipboard.write([
      new window.ClipboardItem({
        'text/plain': Promise.resolve(textOrPromise).then(
          (text) => new Blob([text], { type: 'text/plain' }),
        ),
      }),
    ])
    return textOrPromise
  }
  const text = await textOrPromise
  await navigator.clipboard.writeText(text)
  return text
}

function TicketCard({ ticket, assignees, isTarget, onChanged }) {
  const [open, setOpen] = useState(Boolean(isTarget))
  const [detail, setDetail] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [note, setNote] = useState('')
  const [mode, setMode] = useState(null)
  const [prompt, setPrompt] = useState(null)
  const ref = useRef(null)
  const current = detail || ticket

  useEffect(() => {
    if (isTarget) ref.current?.scrollIntoView?.({ block: 'center' })
  }, [isTarget])

  const loadDetail = useCallback(
    () =>
      apiGet(`/member/feedback/${ticket.id}`).then((data) => {
        setDetail(data.item)
        return data.item
      }),
    [ticket.id],
  )

  useEffect(() => {
    if ((!open && !mode) || detail) return
    loadDetail().catch((err) => setError(err.message))
  }, [open, mode, detail, loadDetail])

  const run = async (action, done) => {
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const data = await action()
      setDetail(data.item)
      onChanged(data.item)
      done?.(data)
      return data
    } catch (err) {
      setError(err.message)
      return null
    } finally {
      setSaving(false)
    }
  }

  const patch = (body, message) =>
    run(
      () => apiPatch(`/member/feedback/${ticket.id}`, body),
      () => message && setNotice(message),
    )

  const startMode = (next) => {
    setMode(next)
    setOpen(true)
    setNotice(null)
  }

  const onStatusSelect = (value) => {
    if (value === current.status) return
    // Done and Won't do go through their composer, so the team decides there
    // whether the reporter hears about it. Needs info needs a question.
    if (value === 'resolved') return startMode('resolution')
    if (value === 'declined') return startMode('decline')
    if (value === 'needs_info' && current.canContact !== false) {
      return startMode('question')
    }
    patch({ status: value }, `Status set to ${STATUS_LABEL[value]}.`)
  }

  const sendMessage = (payload) =>
    run(
      () => apiPost(`/member/feedback/${ticket.id}/messages`, payload),
      (data) => {
        setMode(null)
        const d = data.delivery || {}
        const parts = []
        if (d.inApp) parts.push('in the Hub')
        if (d.email === 'sent') parts.push('by email')
        setNotice(
          d.email === 'failed'
            ? `Saved, but the email failed (${d.emailError}). ${d.inApp ? 'They were told in the Hub.' : ''}`
            : parts.length
              ? `Sent ${parts.join(' and ')}.`
              : 'Saved to the conversation.',
        )
      },
    )

  const closeSilently = (status) =>
    run(
      () => apiPatch(`/member/feedback/${ticket.id}`, { status }),
      () => {
        setMode(null)
        setNotice(
          `Marked ${STATUS_LABEL[status]}. The reporter was not messaged.`,
        )
      },
    )

  const addNote = async (event) => {
    event.preventDefault()
    if (!note.trim()) return
    await run(() =>
      apiPost(`/member/feedback/${ticket.id}/notes`, { body: note }),
    )
    setNote('')
  }

  const copyPrompt = async () => {
    setError(null)
    const pending = detail
      ? buildAgentPrompt(detail)
      : loadDetail().then((item) => buildAgentPrompt(item))
    try {
      const text = await copyText(pending)
      setPrompt({ text: await text, copied: true })
      setNotice('Agent prompt copied. Paste it into an agent with the Hub MCP.')
    } catch {
      // Clipboard refused (permissions or an old browser): show it to copy by hand.
      const text = await Promise.resolve(pending).catch(() => null)
      if (text) setPrompt({ text, copied: false })
      setNotice(null)
    }
  }

  const where = current.sectionTitle
    ? `${current.pageTitle} › ${current.sectionTitle}`
    : current.pageTitle || current.pagePath || 'Page not recorded'
  const who =
    current.reporterName ||
    current.reporterEmail ||
    (current.source === 'public' ? 'Public visitor' : 'Unknown member')
  const messages = detail?.messages || []
  const messageCount = detail ? messages.length : current.messageCount || 0
  const noteCount = detail ? detail.notes?.length || 0 : current.noteCount || 0
  const contactKnown = detail !== null
  const canContact = detail ? detail.canContact : current.contactConsent

  return (
    <article
      ref={ref}
      className={`card cardTight ticketCard ${isTarget ? 'isTarget' : ''}`}
      id={`ticket-${ticket.id}`}
      data-ticket-ref={current.ref || undefined}
    >
      <div className="ticketHead">
        {current.ref && <span className="ticketRef">{current.ref}</span>}
        <span className="chip chip-info">
          {KIND_LABEL[current.kind] || current.kind}
        </span>
        <span
          className={`chip ${STATUS_CHIP[current.status] || 'chip-neutral'}`}
        >
          {STATUS_LABEL[current.status] || current.status}
        </span>
        {current.source === 'public' && (
          <span className="chip chip-neutral">Public site</span>
        )}
        {current.contactConsent ? (
          <span className="chip chip-neutral">OK to contact</span>
        ) : (
          <span className="chip chip-neutral fbChipMuted">No contact</span>
        )}
        {current.assigneeName && (
          <span className="chip chip-neutral">→ {current.assigneeName}</span>
        )}
      </div>
      <p className="ticketWhere">
        <strong>{where}</strong>
        {current.pagePath ? (
          <>
            {' '}
            <A
              className="fbOpenPage"
              href={current.pagePath}
              aria-label={`Open ${current.pagePath}`}
            >
              {current.pagePath}
              <OpenIcon size={13} strokeWidth={2} aria-hidden />
            </A>
          </>
        ) : null}
      </p>
      <p className="ticketText">{current.body || current.title}</p>
      <TicketLinks links={current.links} />
      <p className="metaMuted">
        {who}
        {current.reporterEmail && current.reporterName
          ? ` · ${current.reporterEmail}`
          : ''}
        {current.viewport ? ` · ${current.viewport}` : ''}
        {current.createdAt ? ` · ${formatDateTime(current.createdAt)}` : ''}
      </p>
      {current.githubIssueUrl && (
        <a
          className="metaMuted rowGap"
          href={current.githubIssueUrl}
          target="_blank"
          rel="noreferrer noopener"
        >
          <ExternalLink size={14} strokeWidth={1.75} aria-hidden />
          GitHub issue
        </a>
      )}

      <div className="fbActions" role="group" aria-label="Respond">
        <button
          type="button"
          className={`fbAction ${mode === 'reply' ? 'isActive' : ''}`}
          onClick={() => startMode('reply')}
          disabled={saving || (contactKnown && !canContact)}
        >
          <ReplyIcon size={18} strokeWidth={1.75} aria-hidden />
          Reply
        </button>
        <button
          type="button"
          className={`fbAction ${mode === 'question' ? 'isActive' : ''}`}
          onClick={() => startMode('question')}
          disabled={saving || (contactKnown && !canContact)}
        >
          <AskIcon size={18} strokeWidth={1.75} aria-hidden />
          Ask
        </button>
        <button
          type="button"
          className={`fbAction ${mode === 'resolution' ? 'isActive' : ''}`}
          onClick={() => startMode('resolution')}
          disabled={saving}
        >
          <DoneIcon size={18} strokeWidth={1.75} aria-hidden />
          Done
        </button>
        <button
          type="button"
          className={`fbAction ${mode === 'decline' ? 'isActive' : ''}`}
          onClick={() => startMode('decline')}
          disabled={saving}
        >
          <DeclineIcon size={18} strokeWidth={1.75} aria-hidden />
          Won’t do
        </button>
        <button
          type="button"
          className="fbAction"
          onClick={copyPrompt}
          disabled={saving}
        >
          <PromptIcon size={18} strokeWidth={1.75} aria-hidden />
          Copy agent prompt
        </button>
      </div>
      {!current.contactConsent && (
        <p className="fbNoContact" role="note">
          The reporter did not tick “OK to contact”, so replies and questions
          are off. Use internal notes; Done and Won’t do close it without a
          message.
        </p>
      )}
      {mode && detail && (
        <Composer
          key={mode}
          mode={mode}
          ticket={detail}
          saving={saving}
          onSend={sendMessage}
          onSilent={closeSilently}
          onCancel={() => setMode(null)}
        />
      )}
      {mode && !detail && !error && (
        <p className="metaMuted">Loading ticket…</p>
      )}
      {notice && (
        <p className="fbNotice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="meta" role="alert" style={{ color: 'var(--danger)' }}>
          {error}
        </p>
      )}
      {prompt && (
        <details className="fbPrompt" open={!prompt.copied}>
          <summary>
            {prompt.copied
              ? 'Show the copied prompt'
              : 'Copy this prompt by hand'}
          </summary>
          <textarea
            className="input textarea"
            readOnly
            rows={10}
            value={prompt.text}
            onFocus={(event) => event.target.select()}
            aria-label="Agent prompt"
          />
        </details>
      )}

      <div className="ticketControls">
        <label className="field">
          <span>Status</span>
          <select
            className="input"
            value={current.status}
            disabled={saving}
            onChange={(event) => onStatusSelect(event.target.value)}
          >
            {TICKET_STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Assignee</span>
          <select
            className="input"
            value={current.assigneeAccountId || ''}
            disabled={saving}
            onChange={(event) =>
              patch({ assigneeId: event.target.value || null })
            }
          >
            <option value="">Unassigned</option>
            {assignees.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </label>
        <Button sm variant="ghost" onClick={() => setOpen((value) => !value)}>
          {open
            ? 'Hide conversation'
            : `Conversation (${messageCount}) · Notes (${noteCount})`}
        </Button>
      </div>

      {open && (
        <div className="ticketNotes">
          {!detail && !error && (
            <p className="metaMuted">Loading conversation…</p>
          )}
          {detail && (
            <>
              <p className="fbSectionLabel">Conversation with the reporter</p>
              {messages.length ? (
                <FeedbackThread messages={messages} staffView />
              ) : (
                <p className="metaMuted">
                  {detail.canContact
                    ? 'No messages yet. Reply or Ask above to start one.'
                    : 'No conversation: the reporter cannot be contacted.'}
                </p>
              )}
              <p className="fbSectionLabel">
                Internal notes{' '}
                <span className="metaMuted">· only the team sees these</span>
              </p>
            </>
          )}
          {current.triageNote && (
            <div className="ticketNote">
              <p className="metaMuted">Earlier triage note</p>
              <p>{current.triageNote}</p>
            </div>
          )}
          {(detail?.notes || []).map((item) => (
            <div className="ticketNote" key={item.id}>
              <p>{item.body}</p>
              <p className="metaMuted">
                {item.authorName || 'Team'} · {formatDateTime(item.createdAt)}
              </p>
            </div>
          ))}
          <form className="ticketNoteForm" onSubmit={addNote}>
            <textarea
              className="input textarea"
              rows={2}
              maxLength={2000}
              aria-label={`Internal note for ${current.ref || 'this ticket'}`}
              placeholder="Internal note. Only the team sees this."
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            <Button
              type="submit"
              sm
              variant="secondary"
              disabled={saving || !note.trim()}
            >
              Add note
            </Button>
          </form>
        </div>
      )}
    </article>
  )
}

export function FeedbackQueue() {
  const [status, setStatus] = useState('new')
  const [kind, setKind] = useState('')
  const [page, setPage] = useState('')
  const [assignee, setAssignee] = useState('')
  const [state, setState] = useState({
    items: null,
    pages: [],
    assignees: [],
    counts: {},
    error: null,
  })
  const [target, setTarget] = useState(null)
  const targetId = useRef(
    new URLSearchParams(window.location.search).get('ticket'),
  )

  const load = useCallback(() => {
    const query = new URLSearchParams()
    if (status) query.set('status', status)
    if (kind) query.set('kind', kind)
    if (page) query.set('page', page)
    if (assignee) query.set('assignee', assignee)
    apiGet(`/member/feedback${query.size ? `?${query}` : ''}`)
      .then((data) =>
        setState({
          items: data.items,
          pages: data.pages || [],
          assignees: data.assignees || [],
          counts: data.counts || {},
          error: null,
        }),
      )
      .catch((error) =>
        setState((current) => ({
          ...current,
          items: null,
          error: error.message,
        })),
      )
  }, [status, kind, page, assignee])

  useEffect(() => {
    load()
  }, [load])

  // A notification links straight to one ticket, whatever filters are set.
  useEffect(() => {
    if (!targetId.current) return
    apiGet(`/member/feedback/${targetId.current}`)
      .then((data) => setTarget(data.item))
      .catch(() => setTarget(null))
  }, [])

  const replaceItem = (updated) => {
    setState((current) => {
      const previous = current.items?.find((item) => item.id === updated.id)
      const counts = { ...current.counts }
      if (previous && previous.status !== updated.status) {
        counts[previous.status] = Math.max(
          0,
          (counts[previous.status] || 1) - 1,
        )
        counts[updated.status] = (counts[updated.status] || 0) + 1
      }
      return {
        ...current,
        counts,
        items: current.items?.map((item) =>
          item.id === updated.id ? { ...item, ...updated } : item,
        ),
      }
    })
    setTarget((current) => (current?.id === updated.id ? updated : current))
  }

  const items = state.items || []
  const listed = target ? items.filter((item) => item.id !== target.id) : items

  return (
    <Section
      label="Improvement tickets"
      feedback={false}
      action={
        <div className="pillRow fbStatusPills">
          {STATUS_FILTERS.map(({ value, label }) => {
            const count = state.counts?.[value || 'all']
            return (
              <FilterPill
                key={value || 'all'}
                active={status === value}
                onClick={() => setStatus(value)}
              >
                {label}
                {count ? <span className="fbCount">{count}</span> : null}
              </FilterPill>
            )
          })}
        </div>
      }
    >
      <div className="ticketFilters">
        <label className="field">
          <span className="srOnly">Type</span>
          <select
            className="input"
            aria-label="Filter by type"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="">All types</option>
            {KIND_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="srOnly">Page or section</span>
          <select
            className="input"
            aria-label="Filter by page"
            value={page}
            onChange={(event) => setPage(event.target.value)}
          >
            <option value="">All pages and sections</option>
            {state.pages.map((item) => (
              <option key={item.pageId} value={item.pageId}>
                {item.pageTitle} ({item.count})
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="srOnly">Assignee</span>
          <select
            className="input"
            aria-label="Filter by assignee"
            value={assignee}
            onChange={(event) => setAssignee(event.target.value)}
          >
            <option value="">Anyone</option>
            <option value="me">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
            {state.assignees.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {state.error && <ErrorCard message={state.error} onRetry={load} />}
      {!state.items && !state.error && <Skeletons n={2} />}
      {state.items?.length === 0 && !target && (
        <Empty
          icon={MessageSquarePlus}
          title="Nothing in this queue"
          body="Suggestions sent with the improvement button on any page or section land here."
        />
      )}
      <div className="stackSm">
        {target && (
          <TicketCard
            key={target.id}
            ticket={target}
            assignees={state.assignees}
            isTarget
            onChanged={replaceItem}
          />
        )}
        {listed.map((ticket) => (
          <TicketCard
            key={ticket.id}
            ticket={ticket}
            assignees={state.assignees}
            onChanged={replaceItem}
          />
        ))}
      </div>
    </Section>
  )
}
