import { useEffect, useRef, useState } from 'react'
import {
  TbCircleCheck as CheckCircle2,
  TbMail as Mail,
  TbAlertTriangle as TriangleAlert,
} from 'react-icons/tb'
import { apiPatch, apiPost, useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import { nextDigestSlot } from '../lib/digestSchedule.js'
import { Button, ErrorCard } from './ui.jsx'

const CATEGORIES = [
  {
    key: 'digest',
    label: 'Weekly digest',
    description:
      'Upcoming calls and recent announcements for the constituency and the groups you joined.',
  },
  {
    key: 'deadline',
    label: 'Deadline reminders',
    description:
      'Published announcement deadlines, grouped seven and two days ahead (UTC).',
  },
  {
    key: 'announcement',
    label: 'Hub announcements',
    description: 'Governed updates that the Hub team sends to your scope.',
  },
  {
    key: 'group_mail',
    label: 'Working-group notices',
    description: 'Updates from working groups you joined. Enabled by default.',
  },
  {
    key: 'action_point',
    label: 'Action points',
    description:
      'Tasks and meeting actions assigned to you. On until you turn it off.',
  },
  {
    key: 'policy_news',
    label: 'Policy news',
    description: 'New EU, UNFCCC and G20 policy updates.',
  },
]

const DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

function DigestPreview({ accountId }) {
  const { data, error, loading, retry } = useApi(
    '/member/notifications/digest-preview',
    [accountId],
  )
  if (loading)
    return (
      <p role="status" className="meta">
        Preparing preview…
      </p>
    )
  if (error) return <ErrorCard message={error} onRetry={retry} />
  return (
    <section
      className="digestPreview stackSm"
      aria-label="Weekly digest preview"
    >
      <h3>Your weekly YOUNGO Hub digest</h3>
      <p className="meta">
        If prepared now, this would include constituency updates
        {data.groups.length
          ? ' and updates for ' + data.groups.join(', ')
          : ' only'}
        . Events cover the next seven days and announcements the past seven.
      </p>
      {data.message ? (
        <div className="digestCopy">{data.message}</div>
      ) : (
        <p>No matching updates this week. Empty digests are skipped.</p>
      )}
      <p className="metaMuted">
        Preview only. Nothing was sent or saved. The contents can change before
        delivery.
      </p>
      <Button sm variant="secondary" onClick={retry}>
        Refresh preview
      </Button>
    </section>
  )
}

function Schedule({ form, change }) {
  const slot = nextDigestSlot(form.digestDay, form.digestHourUtc)
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const zones = Array.from(
    new Set([
      form.timezone,
      deviceZone,
      'UTC',
      ...(Intl.supportedValuesOf?.('timeZone') || []),
    ]),
  )
  const local = new Intl.DateTimeFormat('en-GB', {
    timeZone: form.timezone,
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(slot)
  return (
    <div className="stackSm">
      {form.email.digest && (
        <div className="digestSchedule">
          <label className="field">
            <span>Digest day</span>
            <select
              className="input"
              aria-label="Digest day"
              value={form.digestDay}
              onChange={(e) => change({ digestDay: Number(e.target.value) })}
            >
              {DAYS.map((day, index) => (
                <option key={day} value={index}>
                  {day}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Hour (UTC)</span>
            <select
              className="input"
              value={form.digestHourUtc}
              onChange={(e) =>
                change({ digestHourUtc: Number(e.target.value) })
              }
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <label className="field">
        <span>Notification time zone</span>
        <select
          className="input"
          value={form.timezone}
          onChange={(e) => change({ timezone: e.target.value })}
        >
          {zones.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll('_', ' ')}
              {zone === deviceZone ? ' (this device)' : ''}
            </option>
          ))}
        </select>
      </label>
      {form.email.digest && (
        <p className="meta" aria-live="polite">
          Next scheduled slot with these settings is {local}. The schedule stays
          fixed in UTC.
        </p>
      )}
      <p className="metaMuted">
        Event reminders use this time zone. Calendar uses your device time zone.
      </p>
    </div>
  )
}

export function EmailNotificationSettings() {
  const { account } = useAccount()
  const query = useApi('/member/notifications/preferences', [account?.id])
  const state = !query.loading && !query.error ? query.data : null
  const section = useRef(null)
  useEffect(() => {
    if (window.location.hash === '#email-updates')
      section.current?.scrollIntoView({ block: 'start' })
  }, [])
  const [showPreview, setShowPreview] = useState(false)
  const dirty = useRef(false)
  const [form, setForm] = useState(null)
  const [formSource, setFormSource] = useState(null)
  const currentForm = useRef(null)
  currentForm.current = form
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (state && !dirty.current) {
      setForm({
        timezone: state.timezone,
        digestDay: state.digestDay,
        digestHourUtc: state.digestHourUtc,
        email: state.email,
      })
      setFormSource(state)
    }
  }, [state])

  function change(patch) {
    dirty.current = true
    setMessage('')
    setForm((current) => ({ ...current, ...patch }))
  }
  const load = () => {
    setMessage('')
    setError('')
    query.retry()
  }

  const requestVerification = async () => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await apiPost('/member/notifications/verify-email/request')
      setMessage('Verification email sent. Open its link within 24 hours.')
    } catch (thrown) {
      setError(thrown.message)
      if ([401, 403].includes(thrown.status)) query.retry()
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    const submitted = form
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const { email, timezone, digestDay, digestHourUtc } = form
      const result = await apiPatch('/member/notifications/preferences', {
        email,
        timezone,
        digestDay,
        digestHourUtc,
      })
      if (currentForm.current === submitted) {
        setForm(result.preferences)
        dirty.current = false
      }
      setMessage(
        currentForm.current === submitted
          ? 'Email preferences saved.'
          : 'Previous preferences saved. Your newer edits still need saving.',
      )
      query.retry()
    } catch (thrown) {
      setError(thrown.message)
      if ([401, 403].includes(thrown.status)) query.retry()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      id="email-updates"
      ref={section}
      className="card stackSm"
      aria-label="Email notification settings"
    >
      <header className="emailSettingsHeader">
        <div className="notificationHeadingRow">
          <span className="iconTile" aria-hidden>
            <Mail size={20} />
          </span>
          <div className="notificationHeadingCopy">
            <h2>Email updates</h2>
            <p className="meta">
              Email and device alerts are separate. Your Hub inbox stays
              available even if both are off.
            </p>
          </div>
        </div>

        <div className="emailSettingsActions">
          {query.data && !query.error && (
            <Button
              variant="secondary"
              disabled={query.loading || busy}
              onClick={load}
            >
              Refresh email preferences
            </Button>
          )}
          {state?.canPreview && (
            <button
              type="button"
              className="btn btn-secondary"
              aria-expanded={showPreview}
              onClick={() => setShowPreview((open) => !open)}
            >
              {showPreview ? 'Hide digest preview' : 'Preview weekly digest'}
            </button>
          )}
        </div>
      </header>

      {message && (
        <p className="notificationNotice notificationNoticeOk" role="status">
          <CheckCircle2 size={16} aria-hidden />
          {message}
        </p>
      )}
      {error && (
        <p className="notificationNotice notificationNoticeWarn" role="alert">
          <TriangleAlert size={16} aria-hidden />
          {error}
        </p>
      )}

      {query.loading && (
        <p className="meta" role="status">
          Loading email preferences…
        </p>
      )}
      {query.error && <ErrorCard message={query.error} onRetry={load} />}
      {state && !state.deliveryConfigured && (
        <p className="metaMuted" role="status">
          Email delivery is paused. Saved choices will apply when delivery
          resumes.
        </p>
      )}
      <div
        className={
          showPreview && state?.canPreview
            ? 'emailSettingsContent hasPreview'
            : 'emailSettingsContent'
        }
      >
        {showPreview && state?.canPreview && (
          <div className="emailPreviewColumn">
            <DigestPreview accountId={account?.id} />
          </div>
        )}
        {state &&
          (!state.emailVerified ? (
            <div className="stackSm">
              <p className="meta">
                Confirm your account address before enabling digests or alerts.
              </p>
              {state.deliveryConfigured && (
                <Button onClick={requestVerification} disabled={busy}>
                  Send verification email
                </Button>
              )}
            </div>
          ) : form && (dirty.current || formSource === state) ? (
            <div className="emailPreferences">
              <div className="emailCategories">
                {CATEGORIES.map((category) => (
                  <label className="authCheck" key={category.key}>
                    <input
                      type="checkbox"
                      checked={Boolean(form.email[category.key])}
                      onChange={(event) =>
                        change({
                          email: {
                            ...form.email,
                            [category.key]: event.target.checked,
                          },
                        })
                      }
                    />
                    <span>
                      <strong>{category.label}</strong>
                      <small>{category.description}</small>
                    </span>
                  </label>
                ))}
              </div>
              <div className="emailScheduleColumn stackSm">
                <Schedule form={form} change={change} />
                {dirty.current && (
                  <p className="meta" role="status">
                    Unsaved email preferences
                  </p>
                )}
                <p className="metaMuted">
                  Optional email is capped at three messages in seven days.
                  Deadline reminders and announcements are limited to one per
                  day.
                </p>
                <Button onClick={save} disabled={busy}>
                  Save email preferences
                </Button>
              </div>
            </div>
          ) : null)}
      </div>
    </section>
  )
}
