import { useState } from 'react'
import { Button } from '../../components/ui.jsx'
import { apiPost, useApi } from '../../lib/api.js'
import { attributionLine } from '../../../shared/youngo2027.js'

const ACTIONS = {
  pending: ['approve', 'hide'],
  published: ['hide'],
  hidden: ['restore'],
}

export function ModerationDesk() {
  const {
    data: queue,
    error,
    loading,
    retry,
  } = useApi('/member/youngo-2027/moderation')
  const [notes, setNotes] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function act(item, action) {
    const note = notes[item.id]?.trim()
    if (busy || !note || note.length < 3) return
    setBusy(true)
    setMessage('')
    try {
      await apiPost('/member/youngo-2027/moderation', {
        targetType: item.type,
        targetId: item.id,
        action,
        note,
      })
      setNotes((previous) => ({ ...previous, [item.id]: '' }))
      setMessage('Action saved and logged.')
      retry()
    } catch (e) {
      setMessage(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="stack">
      <p className="meta">
        Posts from under-18 members wait here before they appear. Three flags
        hide a post until it is reviewed. Every action is logged with its
        reason. Safeguarding concerns go to the safeguarding focal point.
      </p>
      {message && <p role="status">{message}</p>}
      {error && (
        <div role="alert" className="y27Row">
          <p className="y27Error">{error}</p>
          <Button sm onClick={retry}>
            Retry
          </Button>
        </div>
      )}
      {loading && (
        <p role="status" className="meta">
          Loading moderation queue…
        </p>
      )}
      {queue?.items.length === 0 && !loading && (
        <p className="meta">Nothing to review.</p>
      )}
      {queue?.items.map((item) => (
        <article
          key={`${item.type}-${item.id}`}
          className="card cardTight stack"
        >
          <div className="y27Row">
            <span className="chip chip-neutral">{item.type}</span>
            <span className="chip chip-warn">{item.status}</span>
            {item.openFlags > 0 && (
              <span className="chip chip-danger">{item.openFlags} flags</span>
            )}
            {item.by.minor && <span className="chip chip-info">Under 18</span>}
            {item.demo && <span className="chip chip-neutral">Demo</span>}
          </div>
          {item.title && <strong>{item.title}</strong>}
          <p className="meta">{attributionLine(item.by)}</p>
          <p>{item.body}</p>
          <label className="field">
            <span>Reason for the log</span>
            <input
              className="input"
              required
              minLength={3}
              maxLength={1000}
              aria-describedby={'y27-reason-' + item.id}
              value={notes[item.id] || ''}
              onChange={(e) =>
                setNotes((n) => ({ ...n, [item.id]: e.target.value }))
              }
            />
          </label>
          <p id={'y27-reason-' + item.id} className="meta">
            Enter at least 3 characters to enable a moderation action.
          </p>
          <div className="y27Row">
            {(ACTIONS[item.status] || []).map((action) => (
              <Button
                sm
                key={action}
                variant={
                  action === 'approve' || action === 'restore'
                    ? 'primary'
                    : 'secondary'
                }
                disabled={
                  busy || loading || (notes[item.id]?.trim().length || 0) < 3
                }
                onClick={() => act(item, action)}
              >
                {action[0].toUpperCase() + action.slice(1)}
              </Button>
            ))}
          </div>
        </article>
      ))}
      <h3>Moderation log</h3>
      {queue?.log.length === 0 && !loading && (
        <p className="meta">No actions yet.</p>
      )}
      <ul className="stack">
        {queue?.log.map((entry) => (
          <li key={entry.id} className="meta">
            {new Date(entry.createdAt).toLocaleString()} · {entry.actor} ·{' '}
            {entry.action} {entry.targetType} · {entry.note}
          </li>
        ))}
      </ul>
    </div>
  )
}
