import { useEffect, useState } from 'react'
import { Button } from '../../components/ui.jsx'
import { apiDelete, apiPost, apiPut, useApi } from '../../lib/api.js'
import { fmtDay, fmtMoment } from '../../lib/time.js'
import { useConsultationDraft } from './Drafts.jsx'
import {
  GOAL_AREAS,
  POINT_TYPES,
  REGIONS,
  SUGGESTED_TIME_LABEL,
  attributionLine,
  consultationCallEndsAt,
} from '../../../shared/youngo2027.js'

export function callTime(iso, minutes) {
  const endAt = consultationCallEndsAt({ startsAt: iso, durationMin: minutes })
  const start = fmtMoment(iso)
  const end = fmtMoment(endAt)
  const sameZone = start.localZone === end.localZone
  const localStart =
    start.day + ' ' + start.localTime + (sameZone ? '' : ' ' + start.localZone)
  const localEnd =
    (start.day === end.day ? '' : end.day + ' ') +
    end.localTime +
    ' ' +
    end.localZone
  if (start.isUtc && end.isUtc) return localStart + '–' + localEnd
  const utcDay = fmtDay(iso, 'UTC')
  const utcEndDay = fmtDay(endAt, 'UTC')
  const utcEnd = (utcDay === utcEndDay ? '' : utcEndDay + ' ') + end.utcTime
  return (
    localStart +
    '–' +
    localEnd +
    ' (' +
    utcDay +
    ' ' +
    start.utcTime +
    '–' +
    utcEnd +
    ' UTC)'
  )
}

export function CallSchedule({ data, onCalls }) {
  const [notice, setNotice] = useState(null)
  const [pending, setPending] = useState(null)
  const [clock, setClock] = useState(0)
  const now = Date.now()
  const nextEnd = Math.min(
    ...data.calls.map(consultationCallEndsAt).filter((end) => end > now),
  )
  useEffect(() => {
    if (!Number.isFinite(nextEnd)) return
    const delay = Math.min(Math.max(0, nextEnd - Date.now()), 2_147_483_647)
    const timer = window.setTimeout(() => setClock((tick) => tick + 1), delay)
    return () => window.clearTimeout(timer)
  }, [nextEnd, clock])

  const rsvpOpen = ['draft', 'open'].includes(data.cycle.phase)
  async function rsvp(call) {
    if (pending) return
    setPending(call.id)
    setNotice(null)
    try {
      const path = `/member/youngo-2027/calls/${call.id}/rsvp`
      const result = call.going ? await apiDelete(path) : await apiPut(path, {})
      onCalls(result.calls)
      setNotice({
        id: call.id,
        text: call.going ? 'RSVP withdrawn.' : 'RSVP saved.',
      })
    } catch (e) {
      setNotice({ id: call.id, text: e.message, error: true })
      if (e.code === 'call_ended') setClock((tick) => tick + 1)
    } finally {
      setPending(null)
    }
  }

  const upcoming = data.calls.filter(
    (call) => now < consultationCallEndsAt(call),
  )
  const past = data.calls
    .filter((call) => now >= consultationCallEndsAt(call))
    .reverse()
  const groups = [
    { title: 'Upcoming and in progress', calls: upcoming, ended: false },
    { title: 'Past calls', calls: past, ended: true },
  ]
  return (
    <div className="stack">
      <p className="meta">
        The calls are hosted by the Global Coordination Team (GCT). GCT
        facilitators log what is said on each call into the same input pool as
        the form. Your name is noted only if you agree on the call. Call times
        are suggestions until the GCT confirms them.
      </p>
      {data.calls.length === 0 && (
        <p className="meta">No calls scheduled yet.</p>
      )}
      {groups.map(
        ({ title, calls, ended }) =>
          calls.length > 0 && (
            <section key={title} className="stack y27CallGroup">
              <h3>{title}</h3>
              {calls.map((call) => (
                <article
                  key={call.id}
                  className="card cardTight stack"
                  aria-busy={pending === call.id}
                >
                  <h4>
                    {call.title}
                    {call.demo ? ' · Demo' : ''}
                  </h4>
                  <p className="meta">
                    {callTime(call.startsAt, call.durationMin)}
                    {call.timeConfirmed ? '' : ` · ${SUGGESTED_TIME_LABEL}`}
                  </p>
                  {call.topic && <p>{call.topic}</p>}
                  <p className="meta">
                    {call.rsvps} signed up
                    {call.attendeeCount != null
                      ? ` · ${call.attendeeCount} attended`
                      : ''}
                    {call.points ? ` · ${call.points} points logged` : ''}
                  </p>
                  <div className="y27Row y27CallActions">
                    {ended && <span className="meta">Call ended</span>}
                    {!ended && rsvpOpen && (
                      <Button
                        sm
                        variant={call.going ? 'primary' : 'secondary'}
                        onClick={() => rsvp(call)}
                        aria-pressed={call.going}
                        aria-disabled={Boolean(pending)}
                      >
                        {call.going ? "You're going ✓" : "I'll join"}
                      </Button>
                    )}
                    {!ended &&
                      (call.meetingUrl ? (
                        <a
                          href={call.meetingUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Meeting link
                        </a>
                      ) : (
                        <span className="meta">Meeting link coming soon</span>
                      ))}
                    {call.notesUrl && (
                      <a href={call.notesUrl} target="_blank" rel="noreferrer">
                        Notes
                      </a>
                    )}
                  </div>
                  <p
                    role="status"
                    className={
                      'y27CallNotice ' + (notice?.error ? 'y27Error' : 'meta')
                    }
                  >
                    {notice?.id === call.id ? notice.text : ''}
                  </p>
                </article>
              ))}
            </section>
          ),
      )}
    </div>
  )
}

const EMPTY_POINT = {
  goalArea: '',
  pointType: 'priority',
  text: '',
  organization: '',
  region: '',
  mapa: false,
  speakerName: '',
  nameAgreed: false,
  speakerUnder18: false,
  publishAsProposal: false,
  proposalTitle: '',
}

export function FacilitatorDesk({ data, onCalls }) {
  const [selectedId, setCallId] = useState(data.calls[0]?.id || '')
  const call =
    data.calls.find((item) => item.id === selectedId) || data.calls[0]
  if (!call) return <p className="meta">No calls to log yet.</p>
  return (
    <div className="stack">
      <label className="field">
        <span>Call</span>
        <select
          className="input"
          value={call.id}
          onChange={(e) => setCallId(e.target.value)}
        >
          {data.calls.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
      </label>
      <CallLog
        key={call.id}
        call={call}
        cycleId={data.cycle.id}
        writable={data.access.canWrite}
        onCount={(count) =>
          onCalls((calls) =>
            calls.map((item) =>
              item.id === call.id ? { ...item, attendeeCount: count } : item,
            ),
          )
        }
      />
    </div>
  )
}

function CallLog({ call, cycleId, writable, onCount }) {
  const path = '/member/youngo-2027/calls/' + call.id
  const { data, error, loading, retry } = useApi(path + '/points')
  const [previousGoal, setPreviousGoal] = useState('')
  const {
    value: point,
    edit: setPoint,
    clear,
  } = useConsultationDraft(
    cycleId,
    'call-point:' + call.id,
    { ...EMPTY_POINT, goalArea: previousGoal },
    writable,
  )
  const [attendees, setAttendees] = useState(call.attendeeCount ?? '')
  const [fields, setFields] = useState({})
  const [pointStatus, setPointStatus] = useState('')
  const [countStatus, setCountStatus] = useState('')
  const [busy, setBusy] = useState('')
  const set = (key, value) => setPoint((p) => ({ ...p, [key]: value }))
  const count = Number(attendees)
  const validCount =
    attendees !== '' && Number.isInteger(count) && count >= 0 && count <= 100000

  async function log() {
    if (busy || !writable) return
    setBusy('point')
    setPointStatus('')
    setFields({})
    try {
      const result = await apiPost(path + '/points', point)
      clear()
      setPreviousGoal(point.goalArea)
      setPointStatus(
        result.proposalId
          ? 'Logged and posted to the proposals board.'
          : 'Logged.',
      )
      retry()
    } catch (e) {
      setFields(e.fields || {})
      setPointStatus(e.message)
    } finally {
      setBusy('')
    }
  }

  async function saveAttendees() {
    if (busy || !validCount) return
    setBusy('count')
    setCountStatus('')
    try {
      const result = await apiPut(path + '/attendees', { count })
      onCount(result.attendeeCount)
      setCountStatus('Attendee count saved.')
    } catch (e) {
      setCountStatus(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <div className="y27Row">
        <label className="field">
          <span>Attendees</span>
          <input
            className="input"
            type="number"
            min="0"
            max="100000"
            step="1"
            disabled={busy === 'count'}
            value={attendees}
            onChange={(e) => setAttendees(e.target.value)}
          />
        </label>
        <Button
          sm
          onClick={saveAttendees}
          disabled={Boolean(busy) || !validCount}
        >
          {busy === 'count' ? 'Saving count…' : 'Save count'}
        </Button>
      </div>
      {countStatus && <p role="status">{countStatus}</p>}
      <fieldset
        className="card cardTight stack"
        disabled={!writable || busy === 'point'}
      >
        <h3>Log a point</h3>
        {!writable && (
          <p className="meta">Call input is closed in this phase.</p>
        )}
        <div className="y27Row">
          <label className="field">
            <span>Goal area</span>
            <select
              className="input"
              value={point.goalArea}
              onChange={(e) => set('goalArea', e.target.value)}
            >
              <option value="">Choose</option>
              {GOAL_AREAS.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.title}
                </option>
              ))}
            </select>
            {fields.goalArea && <p className="y27Error">{fields.goalArea}</p>}
          </label>
          <label className="field">
            <span>Type</span>
            <select
              className="input"
              value={point.pointType}
              onChange={(e) => set('pointType', e.target.value)}
            >
              {POINT_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>What was said (summary)</span>
          <textarea
            className="input textarea"
            rows="3"
            value={point.text}
            onChange={(e) => set('text', e.target.value)}
          />
          {fields.text && <p className="y27Error">{fields.text}</p>}
        </label>
        <p className="meta">Speaker tags</p>
        <div className="y27Row">
          <label className="field">
            <span>Organization</span>
            <input
              className="input"
              value={point.organization}
              disabled={point.speakerUnder18}
              onChange={(e) => set('organization', e.target.value)}
            />
          </label>
          <label className="field">
            <span>Region</span>
            <select
              className="input"
              value={point.region}
              onChange={(e) => set('region', e.target.value)}
            >
              <option value="">Choose a region</option>
              {REGIONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <label className="y27Check">
            <input
              type="checkbox"
              checked={point.mapa}
              onChange={(e) => set('mapa', e.target.checked)}
            />
            MAPA
          </label>
          <label className="y27Check">
            <input
              type="checkbox"
              checked={point.speakerUnder18}
              onChange={(e) =>
                setPoint((p) => ({
                  ...p,
                  speakerUnder18: e.target.checked,
                  speakerName: '',
                  nameAgreed: false,
                  organization: '',
                }))
              }
            />
            Speaker is under 18
          </label>
        </div>
        {!point.speakerUnder18 && (
          <div className="y27Row">
            <label className="y27Check">
              <input
                type="checkbox"
                checked={point.nameAgreed}
                onChange={(e) => {
                  const nameAgreed = e.target.checked
                  setPoint((p) => ({
                    ...p,
                    nameAgreed,
                    speakerName: nameAgreed ? p.speakerName : '',
                  }))
                }}
              />
              The speaker agreed to be named
            </label>
            {point.nameAgreed && (
              <label className="field">
                <span>Speaker name (optional)</span>
                <input
                  className="input"
                  value={point.speakerName}
                  onChange={(e) => set('speakerName', e.target.value)}
                />
              </label>
            )}
          </div>
        )}
        {point.pointType === 'proposal' && (
          <div className="stack">
            <label className="y27Check">
              <input
                type="checkbox"
                checked={point.publishAsProposal}
                onChange={(e) => set('publishAsProposal', e.target.checked)}
              />
              Also post it on the proposals board, marked "From Call"
            </label>
            {point.publishAsProposal && (
              <label className="field">
                <span>Proposal title</span>
                <input
                  className="input"
                  value={point.proposalTitle}
                  onChange={(e) => set('proposalTitle', e.target.value)}
                />
              </label>
            )}
          </div>
        )}
        <Button variant="primary" onClick={log} disabled={Boolean(busy)}>
          {busy === 'point' ? 'Logging point…' : 'Log point'}
        </Button>
        {pointStatus && <p role="status">{pointStatus}</p>}
      </fieldset>
      <h3>Logged on this call{data ? ' (' + data.points.length + ')' : ''}</h3>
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
          Loading call points…
        </p>
      )}
      {data?.points.length === 0 && !loading && (
        <p className="meta">No points logged yet.</p>
      )}
      {data?.points.map((p) => (
        <div key={p.id} className="card cardTight">
          <p className="meta">
            {p.goalAreaTitle} · {p.pointType} · {attributionLine(p.by)}
            {p.demo ? ' · Demo' : ''}
          </p>
          <p>{p.text}</p>
        </div>
      ))}
    </>
  )
}
