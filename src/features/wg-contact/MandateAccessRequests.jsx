// Mandate holders decide admin requests to read messages of theirs. Shown
// only when there is something to decide or an active grant.
import { useState } from 'react'
import { apiPost, useApi } from '../../lib/api.js'
import { Button, Section } from '../../components/ui.jsx'

const STATE_TEXT = {
  pending: 'Waiting for your decision',
  granted: 'Granted',
  denied: 'Denied',
  revoked: 'Revoked',
  expired: 'Expired',
}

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

function AccessItem({ item, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const act = async (path, body) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await apiPost(
        `/member/wg-contact-access-requests/${item.id}/${path}`,
        body,
      )
      onChanged()
    } catch (failure) {
      setError(failure.message || 'That did not work. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="card cardTight adminContactItem">
      <p className="wgContactHistoryHead">
        <strong>{item.admin.name} asks to read a message</strong>
        <span className="chip">{STATE_TEXT[item.state] || item.state}</span>
      </p>
      <p className="metaMuted">
        {item.workingGroup?.name} · message “{item.message.subject}” ·{' '}
        {when(item.message.createdAt)}
      </p>
      <p className="cpContactBody">Reason: {item.reason}</p>
      {item.state === 'granted' && item.expiresAt && (
        <p className="metaMuted">Access ends {when(item.expiresAt)}.</p>
      )}
      <div role="alert" aria-live="assertive">
        {error && <p className="fieldError">{error}</p>}
      </div>
      {item.state === 'pending' && (
        <div className="detailActions">
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => act('decision', { decision: 'grant' })}
          >
            Grant for {item.grantDays} days
          </Button>
          <Button
            disabled={busy}
            onClick={() => act('decision', { decision: 'deny' })}
          >
            Deny
          </Button>
        </div>
      )}
      {item.state === 'granted' && (
        <div className="detailActions">
          <Button disabled={busy} onClick={() => act('revoke', {})}>
            Revoke access
          </Button>
        </div>
      )}
    </li>
  )
}

export function MandateAccessRequests() {
  const query = useApi('/member/wg-contact-access-requests/mine')
  const items = query.data?.items || []
  if (query.loading || query.error || !items.length) return null
  return (
    <div id="contact-access">
      <Section label="Admin permission requests">
        <p className="metaMuted">
          Admins can read working-group contact messages, but need your
          permission for messages of mandate holders. A grant covers one message
          for the admin who asked.
        </p>
        <ul className="cpContactList">
          {items.map((item) => (
            <AccessItem key={item.id} item={item} onChanged={query.retry} />
          ))}
        </ul>
      </Section>
    </div>
  )
}
