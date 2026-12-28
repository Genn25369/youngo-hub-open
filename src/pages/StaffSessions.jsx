import { useMemo, useState } from 'react'
import { TbCalendarCheck as CalendarCheck } from 'react-icons/tb'
import {
  A,
  Async,
  Button,
  Empty,
  ErrorCard,
  FilterPill,
  PageHeader,
} from '../components/ui.jsx'
import { ReasonDialog } from '../features/content-workspace/ReasonDialog.jsx'
import { apiPost, useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import { EVERYONE_STATUS, SESSION_STATUS } from '../../shared/cpSessions.js'
import { Chip, sessionWhen } from '../features/cp-sessions/CpSessions.jsx'

const needsAction = (s) =>
  s.status === 'pending_review' ||
  (s.status === 'published' && s.notifyEveryone === 'requested')

const DIALOGS = {
  'decline-link': {
    title: 'Decline link',
    question: 'Why is the link not approved? The Contact Point sees this.',
    submitLabel: 'Decline',
    danger: true,
  },
  'take-down': {
    title: 'Take down session',
    question:
      'Why is it taken down? The Contact Point sees this. Reminders and queued emails stop.',
    submitLabel: 'Take down',
    danger: true,
  },
  'decline-everyone': {
    title: 'Keep reminders to the group',
    question: 'Add a short note for the Contact Point.',
    submitLabel: 'Keep group only',
    danger: false,
  },
}

export function StaffSessions() {
  const { account } = useAccount()
  const query = useApi('/member/staff/sessions', [account?.id])
  const [filter, setFilter] = useState('action')
  const [busy, setBusy] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [flash, setFlash] = useState(null)
  const [error, setError] = useState(null)
  const focus = new URLSearchParams(window.location.search).get('session')
  const items = useMemo(() => query.data?.items || [], [query.data])
  const views = {
    action: items.filter(needsAction),
    live: items.filter((s) => s.status === 'published'),
    all: items,
  }

  const act = async (session, action, reason = '') => {
    setBusy(session.id)
    setError(null)
    setFlash(null)
    try {
      await apiPost(`/member/staff/sessions/${session.id}/${action}`, {
        reason,
      })
      setFlash(
        {
          'approve-link': `Approved. “${session.title}” is live and ${session.groupName} has been notified.`,
          'decline-link': 'Declined. The Contact Point was told.',
          'approve-everyone': `Every member will get reminders for “${session.title}”.`,
          'decline-everyone': 'Reminders stay with the group.',
          'take-down': 'Taken down. Reminders and queued emails stopped.',
        }[action],
      )
      query.retry()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="stack">
      <PageHeader
        icon={CalendarCheck}
        title="Session requests"
        description="Contact Points publish working-group sessions themselves. Check links outside the allowed list, decide on requests to notify every member, and take down anything that should not be live."
      />
      <div className="filterRow" aria-label="Session filter">
        <FilterPill
          active={filter === 'action'}
          onClick={() => setFilter('action')}
        >
          Needs action ({views.action.length})
        </FilterPill>
        <FilterPill
          active={filter === 'live'}
          onClick={() => setFilter('live')}
        >
          Live ({views.live.length})
        </FilterPill>
        <FilterPill active={filter === 'all'} onClick={() => setFilter('all')}>
          All ({items.length})
        </FilterPill>
      </div>
      {flash && (
        <p className="mcFlash" role="status">
          {flash}
        </p>
      )}
      {error && <ErrorCard message={error} />}
      <Async query={query} skeletons={2}>
        {() =>
          views[filter].length === 0 ? (
            <Empty
              icon={CalendarCheck}
              title={
                filter === 'action' ? 'Nothing waiting' : 'No sessions here'
              }
              body="Requests from Contact Points appear here."
            />
          ) : (
            <section className="card">
              <div className="mcQueue">
                {views[filter].map((s) => (
                  <article
                    key={s.id}
                    className={`mcQueueRow cpSessionRow${needsAction(s) ? ' mcQueueRowWarn' : ''}${focus === s.id ? ' cpSessionFocus' : ''}`}
                  >
                    {s.imageUrl && (
                      <img className="cpSessionThumb" src={s.imageUrl} alt="" />
                    )}
                    <div className="mcQueueCopy">
                      <strong>{s.title}</strong>
                      <p className="mcQueueMeta">
                        {s.groupName} · {s.createdByName || 'Contact Point'}
                      </p>
                      <p className="mcQueueMeta">{sessionWhen(s)}</p>
                      <p className="mcQueueMeta cpSessionLink">
                        Link:{' '}
                        <a
                          href={s.registerUrl}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                        >
                          {s.registerHost}
                        </a>
                        {s.linkAllowlisted
                          ? ' (allowed list)'
                          : ' (needs check)'}
                      </p>
                      <div className="cpSessionChips">
                        <Chip map={SESSION_STATUS} status={s.status} />
                        {s.notifyEveryone !== 'none' && (
                          <Chip
                            map={EVERYONE_STATUS}
                            status={s.notifyEveryone}
                          />
                        )}
                      </div>
                      {s.closeReason && (
                        <p className="mcQueueMeta">Reason: {s.closeReason}</p>
                      )}
                    </div>
                    <div className="mcQueueActions">
                      {s.status === 'published' && (
                        <A className="btn btn-ghost btn-sm" href={s.eventUrl}>
                          View
                        </A>
                      )}
                      {s.status === 'pending_review' && (
                        <>
                          <Button
                            sm
                            variant="primary"
                            disabled={busy === s.id}
                            onClick={() => act(s, 'approve-link')}
                          >
                            Approve link and publish
                          </Button>
                          <Button
                            sm
                            variant="ghost"
                            disabled={busy === s.id}
                            onClick={() =>
                              setDialog({ session: s, action: 'decline-link' })
                            }
                          >
                            Decline
                          </Button>
                        </>
                      )}
                      {s.status === 'published' &&
                        s.notifyEveryone === 'requested' && (
                          <>
                            <Button
                              sm
                              variant="primary"
                              disabled={busy === s.id}
                              onClick={() => act(s, 'approve-everyone')}
                            >
                              Notify everyone
                            </Button>
                            <Button
                              sm
                              variant="ghost"
                              disabled={busy === s.id}
                              onClick={() =>
                                setDialog({
                                  session: s,
                                  action: 'decline-everyone',
                                })
                              }
                            >
                              Group only
                            </Button>
                          </>
                        )}
                      {['published', 'pending_review'].includes(s.status) && (
                        <Button
                          sm
                          variant="ghost"
                          disabled={busy === s.id}
                          onClick={() =>
                            setDialog({ session: s, action: 'take-down' })
                          }
                        >
                          Take down
                        </Button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )
        }
      </Async>
      {dialog && (
        <ReasonDialog
          {...DIALOGS[dialog.action]}
          subject={dialog.session.title}
          onClose={() => setDialog(null)}
          onSubmit={(reason) => {
            const { session, action } = dialog
            setDialog(null)
            act(session, action, reason)
          }}
        />
      )}
    </div>
  )
}
