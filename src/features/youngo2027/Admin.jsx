import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui.jsx'
import { apiGet, apiPatch, apiPost } from '../../lib/api.js'
import {
  CONSULT_ROLES,
  CONSULT_ROLE_LABELS,
  PHASES,
  PHASE_LABELS,
  isPublicWorkplanUrl,
} from '../../../shared/youngo2027.js'

const toLocalInput = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
}
const fromLocalInput = (value) => (value ? new Date(value).toISOString() : '')

export function ExportPanel() {
  return (
    <div className="card cardTight stack">
      <h3>Export for Council</h3>
      <p className="meta">
        All input with its source and tags: form answers, proposals with upvote
        and comment counts, call input and comments. Names appear only for
        people who opted in, never for under-18s. Each export is recorded in the
        audit log.
      </p>
      <div className="y27Row">
        <a
          className="btn btn-primary"
          href="/api/member/youngo-2027/export?format=xlsx"
        >
          Download XLSX
        </a>
        <a
          className="btn btn-secondary"
          href="/api/member/youngo-2027/export?format=csv"
        >
          Download CSV
        </a>
      </div>
    </div>
  )
}

function CycleSettings({ cycle, onCycle }) {
  const [form, setForm] = useState({
    phase: cycle.phase,
    previewMode: cycle.previewStored,
    opensAt: toLocalInput(cycle.opensAt),
    closesAt: toLocalInput(cycle.closesAt),
    councilDraftDue: toLocalInput(cycle.councilDraftDue),
    decisionDue: toLocalInput(cycle.decisionDue),
    publicationDue: cycle.publicationDue || '',
    workplanUrl: cycle.workplanUrl || '',
    reason: '',
  })
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const invalidWindow =
    form.opensAt && form.closesAt && form.opensAt >= form.closesAt
  const workplanUrl = form.workplanUrl.trim()
  const validWorkplan = isPublicWorkplanUrl(workplanUrl)
  const workplanRequired = form.phase === 'published'
  const invalidWorkplan =
    (workplanRequired || Boolean(workplanUrl)) && !validWorkplan
  const set = (key) => (e) =>
    setForm((f) => ({
      ...f,
      [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value,
    }))
  async function save(event) {
    event.preventDefault()
    if (invalidWindow || invalidWorkplan || saving) return
    setSaving(true)
    setMessage('')
    try {
      const { cycle: next } = await apiPatch('/member/youngo-2027/cycle', {
        ...form,
        opensAt: fromLocalInput(form.opensAt),
        closesAt: fromLocalInput(form.closesAt),
        councilDraftDue: fromLocalInput(form.councilDraftDue),
        decisionDue: fromLocalInput(form.decisionDue),
      })
      setForm((f) => ({ ...f, reason: '' }))
      setMessage('Saved and logged.')
      onCycle(next)
    } catch (e) {
      setMessage(e.message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <section className="card cardTight stack">
      <h3>Phase and dates</h3>
      <form onSubmit={save} noValidate>
        <fieldset className="stack y27FormFields" disabled={saving}>
          <label className="field">
            <span id="y27-phase-label">Phase</span>
            <select
              className="input"
              aria-labelledby="y27-phase-label"
              value={form.phase}
              onChange={set('phase')}
            >
              {PHASES.map((p) => (
                <option key={p} value={p}>
                  {PHASE_LABELS[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="y27Check">
            <input
              type="checkbox"
              checked={form.previewMode}
              onChange={set('previewMode')}
            />
            Council preview: while the phase is "Not open yet", admins, Council,
            facilitators, moderators and mandate holders can use the page.
          </label>
          {cycle.previewForced && (
            <p className="meta">
              Preview is also forced on by the server setting
              YOUNGO2027_PREVIEW=1.
            </p>
          )}
          <div className="y27Row">
            {[
              ['opensAt', 'Opens'],
              ['closesAt', 'Closes'],
              ['councilDraftDue', 'Council draft due'],
              ['decisionDue', 'Decision due'],
            ].map(([key, label]) => (
              <label key={key} className="field">
                <span>{label}</span>
                <input
                  className="input"
                  type="datetime-local"
                  aria-invalid={key === 'closesAt' && Boolean(invalidWindow)}
                  aria-describedby={
                    key === 'closesAt' && invalidWindow
                      ? 'y27-window-error'
                      : undefined
                  }
                  value={form[key]}
                  onChange={set(key)}
                />
              </label>
            ))}
          </div>
          {invalidWindow && (
            <p id="y27-window-error" className="y27Error">
              Closing time must be after opening time.
            </p>
          )}
          <label className="field">
            <span>Proposed publication date</span>
            <input
              className="input"
              type="date"
              value={form.publicationDue}
              onChange={set('publicationDue')}
            />
          </label>
          <label className="field">
            <span>Public workplan link</span>
            <input
              className="input"
              type="url"
              required={workplanRequired}
              aria-invalid={invalidWorkplan}
              aria-describedby="y27-public-workplan-help"
              value={form.workplanUrl}
              onChange={set('workplanUrl')}
              placeholder="https://"
            />
          </label>
          <p
            id="y27-public-workplan-help"
            className={invalidWorkplan ? 'y27Error' : 'meta'}
          >
            {workplanUrl && !validWorkplan
              ? 'Enter a full HTTPS link of up to 500 characters, without a username or password.'
              : 'Add a public HTTPS workplan link before publishing.'}
          </p>
          {validWorkplan && (
            <div className="stack">
              <a
                className="btn btn-secondary"
                href={workplanUrl}
                target="_blank"
                rel="noreferrer"
              >
                Preview workplan link
              </a>
              <p className="meta">
                Check the link in a signed-out window. Include a short “What we
                heard” summary in the public workplan.
              </p>
            </div>
          )}
          <label className="field">
            <span>Reason (goes in the audit log)</span>
            <input
              className="input"
              required
              value={form.reason}
              onChange={set('reason')}
            />
          </label>
          <Button
            variant="primary"
            type="submit"
            disabled={Boolean(invalidWindow) || invalidWorkplan || saving}
          >
            {saving ? 'Saving…' : 'Save phase and dates'}
          </Button>
        </fieldset>
      </form>
      {message && <p role="status">{message}</p>}
    </section>
  )
}

function DemoData({ onChanged }) {
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  async function run(path, label) {
    setMessage('')
    try {
      const result = await apiPost(path, { reason })
      setMessage(`${label}: ${JSON.stringify(result)}`)
      onChanged()
    } catch (e) {
      setMessage(e.message)
    }
  }
  return (
    <section className="card cardTight stack">
      <h3>Demo data for the Council preview</h3>
      <p className="meta">
        Loads fictional answers, proposals, comments and call points marked
        "Demo". Clear them before launch. Real input is never touched.
      </p>
      <label className="field">
        <span>Reason for demo data change</span>
        <input
          className="input"
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <div className="y27Row">
        <Button onClick={() => run('/member/youngo-2027/demo', 'Loaded')}>
          Load demo data
        </Button>
        <Button
          onClick={() => run('/member/youngo-2027/demo/clear', 'Cleared')}
        >
          Clear demo data
        </Button>
      </div>
      {message && (
        <p role="status" className="meta">
          {message}
        </p>
      )}
    </section>
  )
}

function CallsAdmin({ calls, onCalls }) {
  const blank = {
    id: '',
    title: '',
    topic: '',
    startsAt: '',
    durationMin: 90,
    meetingUrl: '',
    notesUrl: '',
    timeConfirmed: false,
  }
  const [form, setForm] = useState(blank)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const titleRef = useRef(null)
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  function edit(call) {
    setForm({ ...call, startsAt: toLocalInput(call.startsAt) })
    setMessage('')
    titleRef.current?.focus()
  }
  async function save() {
    if (saving) return
    setSaving(true)
    setMessage('')
    try {
      const body = {
        ...form,
        startsAt: fromLocalInput(form.startsAt),
        durationMin: Number(form.durationMin),
      }
      const result = form.id
        ? await apiPatch(`/member/youngo-2027/calls/${form.id}`, body)
        : await apiPost('/member/youngo-2027/calls', body)
      onCalls(result.calls)
      setForm(blank)
      setMessage('Saved.')
    } catch (e) {
      setMessage(e.message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <section className="card cardTight stack">
      <h3>Calls</h3>
      <ul className="stack">
        {calls.map((call) => (
          <li key={call.id} className="y27Row">
            <span>
              {call.title} ·{' '}
              {new Date(call.startsAt)
                .toISOString()
                .slice(0, 16)
                .replace('T', ' ')}{' '}
              UTC
              {call.timeConfirmed ? '' : ' · suggested time'}
              {call.meetingUrl ? '' : ' · no link yet'}
            </span>
            <Button
              sm
              onClick={() => edit(call)}
              disabled={saving}
              aria-label={'Edit ' + call.title}
            >
              Edit
            </Button>
          </li>
        ))}
      </ul>
      <fieldset className="stack y27FormFields" disabled={saving}>
        <legend>{form.id ? 'Edit call' : 'Add a call'}</legend>
        <div className="y27Row y27FieldGrid">
          <label className="field">
            <span>Title</span>
            <input
              ref={titleRef}
              className="input"
              required
              value={form.title}
              onChange={set('title')}
            />
          </label>
          <label className="field">
            <span>Start (your local time)</span>
            <input
              className="input"
              type="datetime-local"
              required
              value={form.startsAt}
              onChange={set('startsAt')}
            />
          </label>
          <label className="field">
            <span>Duration (minutes)</span>
            <input
              className="input"
              type="number"
              min="15"
              value={form.durationMin}
              onChange={set('durationMin')}
            />
          </label>
        </div>
        <label className="field">
          <span>Topic</span>
          <input className="input" value={form.topic} onChange={set('topic')} />
        </label>
        <div className="y27FieldGrid">
          <label className="field">
            <span>Meeting link</span>
            <input
              className="input"
              type="url"
              placeholder="https://"
              value={form.meetingUrl}
              onChange={set('meetingUrl')}
            />
          </label>
          <label className="field">
            <span>Notes link</span>
            <input
              className="input"
              type="url"
              placeholder="https://"
              value={form.notesUrl}
              onChange={set('notesUrl')}
            />
          </label>
        </div>
        <label className="y27Check">
          <input
            type="checkbox"
            checked={Boolean(form.timeConfirmed)}
            onChange={(e) =>
              setForm((f) => ({ ...f, timeConfirmed: e.target.checked }))
            }
          />
          Time confirmed by the GCT (removes the “suggested time” label)
        </label>
        <div className="y27Row">
          <Button variant="primary" onClick={save}>
            {saving ? 'Saving…' : form.id ? 'Update call' : 'Add call'}
          </Button>
          {form.id && (
            <Button
              onClick={() => {
                setForm(blank)
                setMessage('')
              }}
            >
              Cancel
            </Button>
          )}
        </div>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </section>
  )
}

function Roles() {
  const [roles, setRoles] = useState([])
  const [form, setForm] = useState({ email: '', role: 'council', reason: '' })
  const [message, setMessage] = useState('')
  useEffect(() => {
    apiGet('/member/youngo-2027/roles')
      .then((r) => setRoles(r.roles))
      .catch((e) => setMessage(e.message))
  }, [])
  async function change(body) {
    setMessage('')
    try {
      const r = await apiPost('/member/youngo-2027/roles', body)
      setRoles(r.roles)
      setMessage('Saved and logged.')
    } catch (e) {
      setMessage(e.message)
    }
  }
  return (
    <section className="card cardTight stack">
      <h3>Consultation roles</h3>
      <p className="meta">
        Assigned for this cycle only. Admins have every role.
      </p>
      <ul className="stack">
        {roles.map((r) => (
          <li key={`${r.accountId}-${r.role}`} className="y27Row">
            <span>
              {r.name} ({r.email}) · {r.role}
            </span>
            <Button
              sm
              onClick={() =>
                change({
                  email: r.email,
                  role: r.role,
                  enabled: false,
                  reason: form.reason,
                })
              }
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
      <div className="y27Row">
        <label className="field">
          <span>Hub account email</span>
          <input
            className="input"
            type="email"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          />
        </label>
        <select
          className="input"
          value={form.role}
          onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
          aria-label="Role"
        >
          {CONSULT_ROLES.map((role) => (
            <option key={role} value={role}>
              {CONSULT_ROLE_LABELS[role]}
            </option>
          ))}
        </select>
      </div>
      <label className="field">
        <span>Reason for role change</span>
        <input
          className="input"
          required
          value={form.reason}
          onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
        />
      </label>
      <Button variant="primary" onClick={() => change(form)}>
        Assign role
      </Button>
      {message && <p role="status">{message}</p>}
    </section>
  )
}

export function AdminPanel({ data, onCycle, onCalls, reload }) {
  return (
    <div className="stack">
      <CycleSettings cycle={data.cycle} onCycle={onCycle} />
      <DemoData onChanged={reload} />
      <CallsAdmin calls={data.calls} onCalls={onCalls} />
      <Roles />
    </div>
  )
}
