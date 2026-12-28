import { useState } from 'react'
import { TbClipboardCheck as ClipboardCheck } from 'react-icons/tb'
import { WORKING_GROUPS } from '../../shared/workingGroups.js'
import { Async, Button, PageHeader, Section } from '../components/ui.jsx'
import { apiPost, useApi } from '../lib/api.js'

const BODIES = [
  { slug: 'plenary', label: 'Plenary' },
  ...WORKING_GROUPS.map((group) => ({ slug: group.slug, label: group.name })),
]

function MeetingForm({ onDone }) {
  const [bodySlug, setBodySlug] = useState('plenary')
  const [title, setTitle] = useState('')
  const [heldAt, setHeldAt] = useState('')
  const [minutesUrl, setMinutesUrl] = useState('')
  const [extract, setExtract] = useState('')
  const [visibility, setVisibility] = useState('body')
  const [actionTitle, setActionTitle] = useState('')
  const [dueOn, setDueOn] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const body = BODIES.find((item) => item.slug === bodySlug) || BODIES[0]

  async function submit() {
    setBusy(true)
    setError('')
    try {
      await apiPost('/member/meetings', {
        bodySlug: body.slug,
        bodyLabel: body.label,
        title,
        heldAt: heldAt || null,
        minutesUrl,
        extract,
        visibility,
        actions: actionTitle
          ? [{ title: actionTitle, dueOn: dueOn || null }]
          : [],
      })
      setTitle('')
      setActionTitle('')
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card cardTight stack">
      <label className="field">
        <span>Body</span>
        <select
          className="input"
          value={bodySlug}
          onChange={(event) => setBodySlug(event.target.value)}
        >
          {BODIES.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Meeting</span>
        <input
          className="input"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label className="field">
        <span>When</span>
        <input
          className="input"
          type="datetime-local"
          value={heldAt}
          onChange={(event) => setHeldAt(event.target.value)}
        />
      </label>
      <label className="field">
        <span>Minutes link</span>
        <input
          className="input"
          value={minutesUrl}
          onChange={(event) => setMinutesUrl(event.target.value)}
          placeholder="https://"
        />
      </label>
      <label className="field">
        <span>Extract</span>
        <textarea
          className="input textarea"
          rows="3"
          value={extract}
          onChange={(event) => setExtract(event.target.value)}
        />
      </label>
      <label className="field">
        <span>Who can read the actions</span>
        <select
          className="input"
          value={visibility}
          onChange={(event) => setVisibility(event.target.value)}
        >
          <option value="body">The body</option>
          <option value="public">Public representation portal</option>
        </select>
      </label>
      <label className="field">
        <span>First action point</span>
        <input
          className="input"
          value={actionTitle}
          onChange={(event) => setActionTitle(event.target.value)}
        />
      </label>
      <label className="field">
        <span>Due date</span>
        <input
          className="input"
          type="date"
          value={dueOn}
          onChange={(event) => setDueOn(event.target.value)}
        />
      </label>
      {error && <p className="meta">{error}</p>}
      <Button variant="primary" disabled={busy} onClick={submit}>
        Save draft
      </Button>
    </div>
  )
}

export function Meetings() {
  const query = useApi('/member/meetings')
  const [error, setError] = useState('')
  const [dropReason, setDropReason] = useState('')

  async function act(path, body) {
    setError('')
    try {
      await apiPost(path, body)
      query.retry()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="stack">
      <PageHeader
        icon={ClipboardCheck}
        title="Meeting actions"
        description="File the action points that came out of a YOUNGO meeting. A confirmed role on that body can file the meeting."
      />
      <details className="deskDisclosure">
        <summary>New meeting</summary>
        <MeetingForm onDone={query.retry} />
      </details>
      {query.data?.meetings?.some(
        (m) => m.status === 'filed' && m.actions?.length > 0,
      ) && (
        <>
          {' '}
          <label className="field">
            <span>Reason, used when an action is dropped</span>
            <input
              className="input"
              value={dropReason}
              onChange={(event) => setDropReason(event.target.value)}
            />
          </label>
        </>
      )}
      {error && <p className="meta">{error}</p>}
      <Async query={query}>
        {(data) => (
          <Section label="Meetings">
            {data.meetings?.length ? (
              data.meetings.map((meeting) => (
                <article key={meeting.id} className="card cardTight stack">
                  <strong>{meeting.title}</strong>
                  <p className="meta">
                    {meeting.bodyLabel} · {meeting.status}
                    {meeting.visibility === 'public' ? ' · public' : ''}
                  </p>
                  {meeting.status === 'draft' && (
                    <Button
                      sm
                      variant="primary"
                      onClick={() => act(`/member/meetings/${meeting.id}/file`)}
                    >
                      File this meeting
                    </Button>
                  )}
                  <ul className="profileList">
                    {meeting.actions.map((action) => (
                      <li key={action.id}>
                        {action.title} · {action.status}
                        {action.dueOn
                          ? ` · due ${String(action.dueOn).slice(0, 10)}`
                          : ''}
                        {meeting.status === 'filed' && (
                          <span>
                            {' '}
                            {['open', 'in_progress', 'done', 'dropped'].map(
                              (status) => (
                                <Button
                                  key={status}
                                  sm
                                  onClick={() =>
                                    act(
                                      `/member/meeting-actions/${action.id}`,
                                      {
                                        status,
                                        dropReason:
                                          status === 'dropped'
                                            ? dropReason
                                            : '',
                                      },
                                    )
                                  }
                                >
                                  {status === 'in_progress'
                                    ? 'In progress'
                                    : status[0].toUpperCase() + status.slice(1)}
                                </Button>
                              ),
                            )}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </article>
              ))
            ) : (
              <p className="meta">No meetings filed yet.</p>
            )}
          </Section>
        )}
      </Async>
    </div>
  )
}
