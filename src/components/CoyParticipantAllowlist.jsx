import { useEffect, useState } from 'react'
import {
  TbTrash as Trash,
  TbUserPlus as UserPlus,
  TbUsers as Users,
} from 'react-icons/tb'
import { apiDelete, apiGet, apiPost } from '../lib/api.js'
import { Button, ErrorCard } from './ui.jsx'

export function CoyParticipantAllowlist({ onChange }) {
  const [items, setItems] = useState([])
  const [summary, setSummary] = useState(null)
  const [emails, setEmails] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const load = async () => {
    const data = await apiGet('/member/coy/participants')
    setItems(data.items || [])
    setSummary(data.summary || null)
    onChange?.(data.summary || null)
  }

  useEffect(() => {
    load().catch((thrown) => setError(thrown.message))
  }, [])

  const add = async () => {
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const payload = await apiPost('/member/coy/participants', {
        emails,
      })
      setResult(payload)
      setEmails('')
      await load()
    } catch (thrown) {
      setError(thrown.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (accountId) => {
    setBusy(true)
    setError('')
    try {
      await apiDelete(`/member/coy/participants/${accountId}`)
      await load()
    } catch (thrown) {
      setError(thrown.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="coyAllowlist" aria-label="COY participant allowlist">
      <div className="coyAllowlistHeader">
        <span className="iconTile" aria-hidden>
          <Users size={20} strokeWidth={1.75} />
        </span>
        <div>
          <h3>Participant allowlist</h3>
          <p className="metaMuted detailHelp">
            Only Hub accounts you add here receive COY announcements and device
            alerts. Paste emails of registered members, one per line or
            comma-separated.
          </p>
          {summary && (
            <p className="meta">
              {summary.participants} allowlisted · {summary.pushDevices} devices
              · {summary.emailEligible} email-ready
            </p>
          )}
        </div>
      </div>

      <label className="field">
        <span className="fieldLabel">Add by email</span>
        <textarea
          className="input"
          rows={3}
          value={emails}
          onChange={(event) => setEmails(event.target.value)}
          placeholder="delegate@example.org&#10;another@example.org"
        />
      </label>
      <div className="detailActions groupOverviewActions">
        <Button
          variant="secondary"
          onClick={add}
          disabled={busy || !emails.trim()}
        >
          <UserPlus size={17} strokeWidth={1.75} aria-hidden />
          {busy ? 'Adding…' : 'Add to allowlist'}
        </Button>
      </div>

      {error && <ErrorCard message={error} />}
      {result && (
        <p className="meta">
          Added {result.added.length}
          {result.already.length
            ? ` · already listed ${result.already.length}`
            : ''}
          {result.missing.length
            ? ` · no Hub account ${result.missing.length}`
            : ''}
          {result.inactive.length
            ? ` · inactive ${result.inactive.length}`
            : ''}
        </p>
      )}

      {items.length > 0 ? (
        <ul className="coyAllowlistItems">
          {items.map((person) => (
            <li key={person.accountId} className="coyAllowlistItem">
              <div>
                <strong>{person.name || person.email}</strong>
                <p className="metaMuted">{person.email}</p>
              </div>
              <button
                type="button"
                className="iconButton"
                aria-label={`Remove ${person.email}`}
                disabled={busy}
                onClick={() => remove(person.accountId)}
              >
                <Trash size={16} strokeWidth={1.75} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="metaMuted">
          No participants allowlisted yet. Announcements stay blocked until you
          add people.
        </p>
      )}
    </section>
  )
}
