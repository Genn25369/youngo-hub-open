import { useEffect, useState } from 'react'
import { TbSend as Send } from 'react-icons/tb'
import { apiGet, apiPost } from '../lib/api.js'
import { SidePanel } from './SidePanel.tsx'
import { Button } from './ui.jsx'

/**
 * Scoped manual alert. Hidden unless the signed-in person can send one:
 * admins and Focal Points reach everyone or one working group; a Contact
 * Point reaches only a group they hold. Opens in a clean centered dialog so
 * the Master-Detail inbox stays front and center on `/notifications`.
 */
export function NotificationComposer() {
  const [access, setAccess] = useState(null)
  const [open, setOpen] = useState(false)
  const [scopeKey, setScopeKey] = useState('')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [reason, setReason] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    apiGet('/member/notifications/alert-access')
      .then((data) => {
        if (cancelled) return
        setAccess(data)
        if (data.scopes?.[0]) setScopeKey(scopeValue(data.scopes[0]))
      })
      .catch(() => {
        if (!cancelled) setAccess({ canSend: false, scopes: [] })
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!access?.canSend) return null
  const selected =
    access.scopes.find((scope) => scopeValue(scope) === scopeKey) ||
    access.scopes[0]

  const submit = async (event) => {
    event.preventDefault()
    if (!selected || busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const result = await apiPost('/member/notifications/alerts', {
        title,
        message,
        reason,
        scope: { type: selected.type, ids: selected.ids },
        actionUrl: '/',
      })
      setTitle('')
      setMessage('')
      setReason('')
      setStatus(
        result.created
          ? `Sent to ${result.created} ${result.created === 1 ? 'person' : 'people'}.`
          : 'That alert was already sent.',
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="primary"
        sm
        onClick={() => {
          setStatus('')
          setError('')
          setOpen(true)
        }}
      >
        <Send size={16} strokeWidth={1.8} aria-hidden />
        Send an alert
      </Button>
      {open && (
        <SidePanel title="Send an alert" onClose={() => setOpen(false)}>
          <form className="notifCompose" onSubmit={submit}>
            <p className="meta">
              This lands in the inbox, and on phones or laptops that subscribed.
              Email goes out only while mail delivery is on.
            </p>
            <label className="field">
              <span className="fieldLabel">Who receives it</span>
              <select
                className="input"
                value={scopeKey}
                onChange={(event) => setScopeKey(event.target.value)}
              >
                {access.scopes.map((scope) => (
                  <option key={scopeValue(scope)} value={scopeValue(scope)}>
                    {scope.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="fieldLabel">Title</span>
              <input
                className="input"
                value={title}
                maxLength={160}
                required
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="fieldLabel">Message</span>
              <textarea
                className="input"
                value={message}
                maxLength={500}
                required
                rows={3}
                onChange={(event) => setMessage(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="fieldLabel">Why you are sending this</span>
              <input
                className="input"
                value={reason}
                maxLength={500}
                required
                minLength={8}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            {error ? <p className="fieldError">{error}</p> : null}
            {status ? <p role="status">{status}</p> : null}
            <div className="rowGap">
              <Button type="submit" variant="primary" disabled={busy}>
                {busy ? 'Sending…' : 'Send alert'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setOpen(false)}
              >
                Close
              </Button>
            </div>
          </form>
        </SidePanel>
      )}
    </>
  )
}

function scopeValue(scope) {
  return `${scope.type}:${(scope.ids || []).join(',')}`
}
