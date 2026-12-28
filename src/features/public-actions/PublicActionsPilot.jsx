import { useState } from 'react'
import { apiPost, apiPatch, useApi } from '../../lib/api.js'
import { Button } from '../../components/ui.jsx'
import { formatActionDeadline } from '../../components/ThisWeek.jsx'

const ZONES = [
  'UTC',
  'Europe/Berlin',
  'Europe/London',
  'America/New_York',
  'America/Sao_Paulo',
  'Africa/Nairobi',
  'Asia/Kolkata',
  'Asia/Manila',
  'Australia/Sydney',
]

function zoneOffsetMinutes(zone, at) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(at))
      .map((p) => [p.type, p.value]),
  )
  const asUtc = Date.UTC(
    +parts.year,
    +parts.month - 1,
    +parts.day,
    +parts.hour,
    +parts.minute,
    +parts.second,
  )
  return Math.round((asUtc - at) / 60000)
}

/** "2027-01-15T23:59" wall time in a zone → ISO string with explicit offset. */
export function wallTimeToOffsetIso(wall, zone) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(wall || '')) return ''
  const naive = Date.parse(`${wall}:00Z`)
  let offset = zoneOffsetMinutes(zone, naive)
  offset = zoneOffsetMinutes(zone, naive - offset * 60000)
  const sign = offset < 0 ? '-' : '+'
  const abs = Math.abs(offset)
  const hh = String(Math.floor(abs / 60)).padStart(2, '0')
  const mm = String(abs % 60).padStart(2, '0')
  return `${wall}:00${sign}${hh}:${mm}`
}

const EMPTY = {
  title: '',
  sourceUrl: '',
  deadlineWall: '',
  deadlineZone: 'Europe/Berlin',
  ownerTeam: '',
  nextActionUrl: '',
  nextActionLabel: '',
  visibility: 'public',
}

const STATUS_LABEL = {
  draft: 'Draft (not public)',
  pending_review: 'Awaiting review (not public)',
  open: 'Open',
  closed: 'Closed',
  withdrawn: 'Withdrawn',
}

/**
 * Contact-point pilot: submit public actions for "This week" and, for
 * reviewers, publish or decline them. Renders nothing outside the pilot.
 */
export function PublicActionsPilot({ slug }) {
  const query = useApi(`/member/public-actions/${encodeURIComponent(slug)}`, [
    slug,
  ])
  const [form, setForm] = useState(EMPTY)
  const [fields, setFields] = useState({})
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notes, setNotes] = useState({})
  if (query.loading || query.error || !query.data) return null
  const { items = [], canSubmit, canReview, pilot } = query.data
  if (!canSubmit && !canReview) return null

  const set = (key) => (event) =>
    setForm((current) => ({ ...current, [key]: event.target.value }))

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setMessage(null)
    setFields({})
    try {
      await apiPost(`/member/public-actions/${encodeURIComponent(slug)}`, {
        ...form,
        deadlineAt: wallTimeToOffsetIso(form.deadlineWall, form.deadlineZone),
      })
      setForm(EMPTY)
      setMessage(
        'Submitted for review. It stays off public pages until a reviewer publishes it.',
      )
      query.retry()
    } catch (error) {
      setFields(error.fields || {})
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  const review = async (item, decision) => {
    if (busy) return
    setBusy(true)
    setMessage(null)
    try {
      await apiPost(`/member/public-actions/review/${item.id}`, {
        decision,
        note: notes[item.id] || '',
        expectedVersion: item.version,
      })
      query.retry()
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  const close = async (item) => {
    if (busy) return
    setBusy(true)
    try {
      await apiPatch(
        `/member/public-actions/${encodeURIComponent(slug)}/${item.id}`,
        { close: true },
      )
      query.retry()
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card publicActionsPilot" aria-labelledby="pa-title">
      <h2 id="pa-title">This week · public actions (pilot)</h2>
      <p className="meta">
        Pilot with the {pilot?.name} working group. Add an action with its
        official source and deadline. A different reviewer checks the source,
        deadline and visibility before it can appear on public pages. Use team
        or role names, never personal contact details.
      </p>
      {message && (
        <p className="meta" role="status">
          {message}
        </p>
      )}
      {canSubmit && (
        <form className="stack" onSubmit={submit} noValidate>
          {[
            ['title', 'Title', 'text'],
            ['sourceUrl', 'Official source (https://)', 'url'],
            ['ownerTeam', 'Owner team (team or role)', 'text'],
            ['nextActionUrl', 'Next action link (https://)', 'url'],
            ['nextActionLabel', 'Next action label (optional)', 'text'],
          ].map(([key, label, type]) => (
            <label key={key} className="field">
              <span>{label}</span>
              <input
                className="input"
                type={type}
                value={form[key]}
                onChange={set(key)}
                aria-invalid={!!fields[key]}
              />
              {fields[key] && <span className="fieldError">{fields[key]}</span>}
            </label>
          ))}
          <div className="formRow">
            <label className="field">
              <span>Deadline (local time in the zone)</span>
              <input
                className="input"
                type="datetime-local"
                value={form.deadlineWall}
                onChange={set('deadlineWall')}
                aria-invalid={!!fields.deadlineAt}
              />
              {fields.deadlineAt && (
                <span className="fieldError">{fields.deadlineAt}</span>
              )}
            </label>
            <label className="field">
              <span>Time zone</span>
              <select
                className="input"
                value={form.deadlineZone}
                onChange={set('deadlineZone')}
              >
                {ZONES.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Visibility</span>
              <select
                className="input"
                value={form.visibility}
                onChange={set('visibility')}
              >
                <option value="public">Public (after review)</option>
                <option value="member">Members only</option>
              </select>
            </label>
          </div>
          <Button type="submit" variant="primary" disabled={busy}>
            Submit for review
          </Button>
        </form>
      )}
      <ul className="stack publicActionsList">
        {items.map((item) => {
          const when = formatActionDeadline(item.deadlineAt, item.deadlineZone)
          return (
            <li key={item.id} className="card cardTight">
              <strong>{item.title}</strong>
              <p className="metaMuted">
                {STATUS_LABEL[item.status] || item.status} ·{' '}
                {item.visibility === 'public' ? 'Public' : 'Members only'} ·{' '}
                {when.local || when.utc} ({when.zone}) · {item.ownerTeam}
              </p>
              <p className="metaMuted">
                Source:{' '}
                <a href={item.sourceUrl} target="_blank" rel="noreferrer">
                  {item.sourceUrl}
                </a>
              </p>
              {canReview && item.status === 'pending_review' && (
                <div className="stack">
                  <label className="field">
                    <span>What you checked (source, deadline, visibility)</span>
                    <input
                      className="input"
                      value={notes[item.id] || ''}
                      onChange={(event) =>
                        setNotes((current) => ({
                          ...current,
                          [item.id]: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <div className="rowGap">
                    <Button
                      variant="primary"
                      sm
                      disabled={busy}
                      onClick={() => review(item, 'publish')}
                    >
                      Publish
                    </Button>
                    <Button
                      sm
                      disabled={busy}
                      onClick={() => review(item, 'decline')}
                    >
                      Send back
                    </Button>
                  </div>
                </div>
              )}
              {canSubmit && item.status === 'open' && (
                <Button sm disabled={busy} onClick={() => close(item)}>
                  Close
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
