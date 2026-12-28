import { useEffect, useState } from 'react'
import {
  TbCalendarPlus as CalendarPlus,
  TbExternalLink as External,
} from 'react-icons/tb'
import { A, Button, Empty, ErrorCard } from '../../components/ui.jsx'
import { ReasonDialog } from '../content-workspace/ReasonDialog.jsx'
import { apiPost, useApi } from '../../lib/api.js'
import {
  EVERYONE_STATUS,
  SESSION_STATUS,
  formatUtcRange,
  formatInZone,
  zoneCity,
} from '../../../shared/cpSessions.js'
import { SessionForm } from './SessionForm.jsx'
import { viewerZone } from './sessionTime.js'

export function Chip({ map, status }) {
  const [cls, label] = map[status] || ['chip-neutral', status]
  return (
    <span className={`chip ${cls}`}>
      <span className="cdot" />
      {label}
    </span>
  )
}

export function sessionWhen(session) {
  const mine = viewerZone()
  const utc = formatUtcRange(session.startsAt, session.endsAt)
  return mine === 'UTC'
    ? utc
    : `${utc} · ${formatInZone(session.startsAt, mine, { withYear: false })} ${zoneCity(mine)}`
}

function emailLine(session) {
  const email = session.groupEmail || {}
  if (session.status === 'pending_review') return 'Not sent yet'
  if (email.skipped === 'rate_limited')
    return 'Email skipped: the group already had 3 today'
  if (email.skipped === 'email_not_configured') return 'Email is switched off'
  if (email.skipped) return 'Email not sent'
  if (email.at)
    return `Email sent to ${email.queued} member${email.queued === 1 ? '' : 's'}`
  return 'No email'
}

function reachMessage(result) {
  const s = result.session
  if (s.status === 'pending_review')
    return 'Sent for a staff check. Nothing is published until staff approve the link.'
  const r = result.reach
  if (!r) return 'Session updated.'
  const email =
    r.emailSkipped === 'rate_limited'
      ? 'The group email was skipped because the group already had 3 emails today.'
      : r.emailQueued
        ? `${r.emailQueued} email${r.emailQueued === 1 ? '' : 's'} queued.`
        : ''
  return `Published. ${r.inApp} member${r.inApp === 1 ? '' : 's'} notified in the Hub. ${email}${s.notifyEveryone === 'requested' ? ' Staff will look at your request to notify everyone.' : ''}`.trim()
}

export function CpSessions({ slug, groupName }) {
  const query = useApi(`/member/cp/${encodeURIComponent(slug)}/sessions`, [
    slug,
  ])
  const [editing, setEditing] = useState(null)
  const [cancelling, setCancelling] = useState(null)
  const [flash, setFlash] = useState(null)
  const [error, setError] = useState(null)
  const name = query.data?.group?.name || groupName || slug

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('new') === '1') setEditing('new')
  }, [])

  const items = query.data?.items || []
  const open = items.filter((s) =>
    ['published', 'pending_review'].includes(s.status),
  )
  const closed = items.filter(
    (s) => !['published', 'pending_review'].includes(s.status),
  )

  const cancel = async (reason) => {
    const session = cancelling
    setCancelling(null)
    setError(null)
    try {
      await apiPost(
        `/member/cp/${encodeURIComponent(slug)}/sessions/${session.id}/cancel`,
        { reason },
      )
      setFlash(
        session.status === 'published'
          ? 'Session cancelled. Reminders stopped and the group was told in the Hub.'
          : 'Request withdrawn.',
      )
      query.retry()
    } catch (err) {
      setError(err.message)
    }
  }

  const row = (session) => (
    <div
      key={session.id}
      className={`mcQueueRow cpSessionRow${session.status === 'pending_review' ? ' mcQueueRowWarn' : ''}`}
    >
      {session.imageUrl && (
        <img className="cpSessionThumb" src={session.imageUrl} alt="" />
      )}
      <div className="mcQueueCopy">
        <strong>{session.title}</strong>
        <p className="mcQueueMeta">{sessionWhen(session)}</p>
        <div className="cpSessionChips">
          <Chip map={SESSION_STATUS} status={session.status} />
          {session.notifyEveryone !== 'none' && (
            <Chip map={EVERYONE_STATUS} status={session.notifyEveryone} />
          )}
          <span className="mcQueueMeta mono">{emailLine(session)}</span>
        </div>
        {session.closeReason && (
          <p className="mcQueueMeta">Reason: {session.closeReason}</p>
        )}
      </div>
      {['published', 'pending_review'].includes(session.status) && (
        <div className="mcQueueActions">
          {session.status === 'published' && (
            <A className="btn btn-ghost btn-sm" href={session.eventUrl}>
              <External size={15} aria-hidden /> View
            </A>
          )}
          {session.canEdit && (
            <>
              <Button
                sm
                variant="secondary"
                onClick={() => setEditing(session)}
              >
                Edit
              </Button>
              <Button sm variant="ghost" onClick={() => setCancelling(session)}>
                Cancel
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  )

  return (
    <section className="card cpSessions" id="sessions">
      <div className="mcSectionHead">
        <h2>Sessions</h2>
        <Button
          sm
          variant="primary"
          onClick={() => {
            setFlash(null)
            setEditing('new')
          }}
        >
          <CalendarPlus size={16} aria-hidden /> New session
        </Button>
      </div>
      <p className="meta">
        Publish a call or session for {name}. It goes on the calendar and Home,
        and your group gets an email, a Hub notice and reminders.
      </p>
      {flash && (
        <p className="mcFlash" role="status">
          {flash}
        </p>
      )}
      {error && <ErrorCard message={error} />}
      {query.loading ? (
        <p role="status" className="meta">
          Loading sessions…
        </p>
      ) : query.error ? (
        <ErrorCard message={query.error.message} onRetry={query.retry} />
      ) : !items.length ? (
        <Empty
          icon={CalendarPlus}
          title="No sessions yet"
          body="Use New session to post your group's next call."
        />
      ) : (
        <div className="mcQueue">
          {open.map(row)}
          {closed.length > 0 && (
            <details className="cpSessionPast">
              <summary>Closed ({closed.length})</summary>
              <div className="mcQueue">{closed.map(row)}</div>
            </details>
          )}
        </div>
      )}
      {editing && (
        <SessionForm
          slug={slug}
          groupName={name}
          session={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(result) => {
            setEditing(null)
            setFlash(reachMessage(result))
            query.retry()
          }}
        />
      )}
      {cancelling && (
        <ReasonDialog
          title="Cancel session"
          subject={cancelling.title}
          question={
            cancelling.status === 'published'
              ? 'Why is it cancelled? Your group sees this in the Hub.'
              : 'Why are you withdrawing it?'
          }
          submitLabel="Cancel session"
          danger
          onSubmit={cancel}
          onClose={() => setCancelling(null)}
        />
      )}
    </section>
  )
}
