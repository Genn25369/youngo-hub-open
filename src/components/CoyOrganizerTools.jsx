import { useState } from 'react'
import {
  TbBell as Bell,
  TbBellRinging as BellRing,
  TbCircleCheck as CheckCircle2,
  TbMail as Mail,
  TbAlertTriangle as TriangleAlert,
} from 'react-icons/tb'
import { apiGet, apiPost } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import { CoyParticipantAllowlist } from './CoyParticipantAllowlist.jsx'
import { Button, ErrorCard, FilterPill } from './ui.jsx'

const TITLE_MAX = 120
const BODY_MAX = 1800
const CONFIRM = 'COY'

function canManageCoy(account) {
  return (
    account?.isAdmin ||
    account?.access?.capabilities?.includes('wg.manage:coy') ||
    account?.access?.managedWgs?.includes('coy')
  )
}

/**
 * COY organizers manage the participant allowlist and announce only to those
 * people via Hub notice, email, and device alerts.
 */
export function CoyOrganizerTools() {
  const { account } = useAccount()
  const canSend = canManageCoy(account)
  const [mode, setMode] = useState('allowlist')
  const [title, setTitle] = useState('COY · Session update')
  const [body, setBody] = useState('')
  const [reason, setReason] = useState('COY21 live programme update')
  const [channels, setChannels] = useState({
    hub: true,
    push: true,
    email: true,
  })
  const [confirm, setConfirm] = useState('')
  const [summary, setSummary] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  if (!canSend) return null

  const selectedChannels = Object.entries(channels)
    .filter(([, on]) => on)
    .map(([key]) => key)
  const copyReady =
    title.trim().length >= 4 &&
    body.trim().length >= 8 &&
    reason.trim().length >= 8 &&
    selectedChannels.length > 0
  const confirmed = confirm.trim().toUpperCase() === CONFIRM
  const hasAudience = (summary?.participants || 0) > 0
  const canSubmit =
    copyReady && confirmed && !busy && (mode === 'allowlist' || hasAudience)

  const toggleChannel = (key) =>
    setChannels((current) => ({ ...current, [key]: !current[key] }))

  const send = async () => {
    setBusy(true)
    setError('')
    setResult(null)
    try {
      if (mode === 'push-only') {
        const payload = await apiPost('/push/send', {
          userIds: 'coy',
          title: title.trim(),
          body: body.trim().slice(0, 180),
          data: { url: '/groups/coy' },
          tag: 'coy-session',
        })
        setResult({ push: payload })
      } else {
        const payload = await apiPost(
          '/member/coy/announce',
          {
            title: title.trim(),
            message: body.trim(),
            reason: reason.trim(),
            channels: selectedChannels,
          },
          {
            'x-idempotency-key':
              globalThis.crypto?.randomUUID?.() || String(Date.now()),
          },
        )
        setResult(payload)
      }
      setConfirm('')
      setBody('')
      const next = await apiGet('/member/coy/participants/summary').catch(
        () => null,
      )
      if (next) setSummary(next)
    } catch (thrown) {
      setError(thrown.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className="card groupOverview coyOrganizerCard"
      aria-label="COY organizer tools"
    >
      <div className="groupOverviewCopy">
        <h2>COY organizer tools</h2>
        <p className="metaMuted detailHelp">
          Allowlist the actual COY participants first. Announcements and device
          alerts only reach that list — never the whole Hub. Type{' '}
          <strong className="mono">{CONFIRM}</strong> to confirm a send.
        </p>
        {summary && mode !== 'allowlist' && (
          <p className="meta">
            {summary.participants} allowlisted · {summary.pushDevices} devices ·{' '}
            {summary.emailEligible} email-ready
          </p>
        )}
      </div>

      <div className="stack">
        <div
          className="coyOrganizerModes"
          role="tablist"
          aria-label="Organizer mode"
        >
          <FilterPill
            active={mode === 'allowlist'}
            onClick={() => setMode('allowlist')}
          >
            Allowlist
          </FilterPill>
          <FilterPill
            active={mode === 'announce'}
            onClick={() => setMode('announce')}
          >
            Announcement
          </FilterPill>
          <FilterPill
            active={mode === 'push-only'}
            onClick={() => setMode('push-only')}
          >
            Urgent device alert
          </FilterPill>
        </div>

        {mode === 'allowlist' ? (
          <CoyParticipantAllowlist onChange={setSummary} />
        ) : (
          <>
            {!hasAudience && (
              <p className="metaMuted">
                <TriangleAlert size={15} strokeWidth={1.75} aria-hidden /> Add
                people on the Allowlist tab before sending.
              </p>
            )}

            <label className="field">
              <span className="fieldLabel">Title</span>
              <input
                className="input"
                maxLength={TITLE_MAX}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="fieldLabel">Message</span>
              <textarea
                className="input"
                rows={4}
                maxLength={BODY_MAX}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Room change, surprise plenary, programme update, or extra evening event…"
              />
            </label>

            {mode === 'announce' && (
              <>
                <label className="field">
                  <span className="fieldLabel">Reason (audit)</span>
                  <input
                    className="input"
                    maxLength={500}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
                <fieldset className="coyChannelField">
                  <legend className="fieldLabel">Channels</legend>
                  <label className="checkRow">
                    <input
                      type="checkbox"
                      checked={channels.hub}
                      onChange={() => toggleChannel('hub')}
                    />
                    Hub notice for allowlisted participants
                  </label>
                  <label className="checkRow">
                    <input
                      type="checkbox"
                      checked={channels.push}
                      onChange={() => toggleChannel('push')}
                    />
                    Device alert
                  </label>
                  <label className="checkRow">
                    <input
                      type="checkbox"
                      checked={channels.email}
                      onChange={() => toggleChannel('email')}
                    />
                    Email (group mail opt-in)
                  </label>
                </fieldset>
              </>
            )}

            <label className="field">
              <span className="fieldLabel">Confirm with {CONFIRM}</span>
              <input
                className="input"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                autoComplete="off"
              />
            </label>

            {error && <ErrorCard message={error} />}
            {result && (
              <p className="meta">
                <CheckCircle2 size={16} strokeWidth={1.75} aria-hidden />{' '}
                {result.notice ? 'Hub notice posted. ' : ''}
                {result.email
                  ? `Email queued ${result.email.queued}/${result.email.eligible}. `
                  : ''}
                {result.push
                  ? `Push sent ${result.push.sent || 0}, failed ${
                      result.push.failed || 0
                    }.`
                  : ''}
              </p>
            )}

            <div className="detailActions groupOverviewActions">
              <Button variant="primary" onClick={send} disabled={!canSubmit}>
                {mode === 'push-only' ? (
                  <BellRing size={18} strokeWidth={1.75} aria-hidden />
                ) : (
                  <Mail size={18} strokeWidth={1.75} aria-hidden />
                )}
                {busy
                  ? 'Sending…'
                  : mode === 'push-only'
                    ? 'Send device alert'
                    : 'Send announcement'}
              </Button>
              <a
                className="btn btn-ghost btn-sm"
                href="/guides/coy-notifications.html"
              >
                <Bell size={16} strokeWidth={1.75} aria-hidden />
                Delegate how-to
              </a>
            </div>
            {!confirmed && copyReady && hasAudience && (
              <p className="metaMuted">
                <TriangleAlert size={15} strokeWidth={1.75} aria-hidden />{' '}
                Confirm with {CONFIRM} before sending to the allowlist.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  )
}

/** @deprecated Use CoyOrganizerTools */
export function CoySessionAlert() {
  return <CoyOrganizerTools />
}
