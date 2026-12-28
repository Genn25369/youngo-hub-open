import { useEffect, useState } from 'react'
import { apiGet, apiPost, apiPut } from '../lib/api.js'
import { Button } from './ui.jsx'

const SECTION_ORDER = [
  'introduction',
  'last_session',
  'next_session',
  'wg_actions',
]

function Refs({ cites, sources }) {
  if (!cites?.length) return null
  return (
    <sup className="nb-refs">
      {cites.map((n, index) => {
        const source = sources?.find((s) => s.n === n)
        return (
          <span key={n}>
            {index ? ',' : ''}
            {source?.url ? (
              <a href={source.url} target="_blank" rel="noreferrer">
                {n}
              </a>
            ) : (
              n
            )}
          </span>
        )
      })}
    </sup>
  )
}

function CitePicker({ cites = [], sources = [], onChange }) {
  if (!sources.length) return null
  return (
    <fieldset className="nb-cite-picker">
      <legend>Sources cited</legend>
      {sources.map((source) => (
        <label key={source.n}>
          <input
            type="checkbox"
            checked={cites.includes(source.n)}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? [...cites, source.n].sort((a, b) => a - b)
                  : cites.filter((n) => n !== source.n),
              )
            }
          />
          [{source.n}] {source.label}
        </label>
      ))}
    </fieldset>
  )
}

const OUTCOME_LABELS = {
  adopted: 'Adopted',
  draft: 'Draft',
  deferred: 'Deferred',
  no_agreement: 'No agreement',
}

const SESSION_DATES = [
  {
    date: '2027-06-07',
    end: '2027-06-17',
    label: 'SB66, Bonn',
    kind: 'session',
  },
  {
    date: '2027-11-08',
    end: '2027-11-19',
    label: 'COP32, Addis Ababa',
    kind: 'session',
  },
]

function shortDate(iso, withYear = false) {
  if (!iso) return ''
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  })
}

function OutcomeChips({ outcomes, sources }) {
  if (!outcomes?.length) return null
  return (
    <ul className="nb-chips" aria-label="Key outcomes">
      {outcomes.map((outcome, index) => (
        <li
          key={index}
          className={`nb-chip nb-chip-${String(outcome.status || '').replace(/_/g, '-')}`}
        >
          <span className="nb-chip-status">
            {OUTCOME_LABELS[outcome.status] || outcome.statusLabel}
          </span>
          <span className="nb-chip-label">
            {outcome.label}
            <Refs cites={outcome.cites} sources={sources} />
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Action due dates plus the fixed SB66 and COP32 dates, in date order. */
export function keyDates(briefing) {
  const items = []
  const actions =
    (briefing.sections || []).find((s) => s.id === 'wg_actions')?.actions || []
  for (const action of actions) {
    if (action.due)
      items.push({
        date: action.due,
        label: action.title,
        kind: 'deadline',
      })
  }
  for (const session of SESSION_DATES) items.push({ ...session })
  return items.sort((a, b) => a.date.localeCompare(b.date))
}

function KeyDates({ briefing }) {
  const items = keyDates(briefing)
  if (!items.length) return null
  return (
    <section className="nb-section nb-timeline" aria-label="Key dates">
      <h4 className="nb-section-title">Key dates</h4>
      <ol className="nb-timeline-list">
        {items.map((item, index) => (
          <li
            key={`${item.date}-${index}`}
            className={`nb-timeline-item nb-timeline-${item.kind}`}
          >
            <span className="nb-timeline-date">
              {item.end
                ? `${shortDate(item.date)} – ${shortDate(item.end, true)}`
                : shortDate(item.date, true)}
            </span>
            <span className="nb-timeline-label">
              {item.kind === 'deadline'
                ? `Deadline: ${item.label}`
                : item.label}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function ActionCards({ actions, sources }) {
  if (!actions?.length) return null
  return (
    <ol className="nb-action-cards">
      {actions.map((action, index) => {
        const due = action.due ? new Date(`${action.due}T00:00:00Z`) : null
        return (
          <li className="nb-action-card" key={index}>
            <div className="nb-action-date" aria-hidden={!due}>
              {due ? (
                <>
                  <span className="nb-action-day">
                    {due.toLocaleDateString('en-GB', {
                      day: 'numeric',
                      timeZone: 'UTC',
                    })}
                  </span>
                  <span className="nb-action-month">
                    {due.toLocaleDateString('en-GB', {
                      month: 'short',
                      year: 'numeric',
                      timeZone: 'UTC',
                    })}
                  </span>
                </>
              ) : (
                <span className="nb-action-nodate">No fixed deadline</span>
              )}
            </div>
            <div className="nb-action-body">
              <p className="nb-action-title">
                {action.title}
                <Refs cites={action.cites} sources={sources} />
              </p>
              {due ? (
                <p className="nb-due">Deadline: {action.dueLabel}</p>
              ) : null}
              <p className="nb-owner">Owner: {action.owner || 'Whole WG'}</p>
              <p className="nb-paragraph">{action.detail}</p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export function BriefingView({ briefing }) {
  if (!briefing) return null
  const sources = briefing.sources || []
  const sections = [...(briefing.sections || [])].sort(
    (a, b) => SECTION_ORDER.indexOf(a.id) - SECTION_ORDER.indexOf(b.id),
  )
  return (
    <div className="nb-doc nb-readable">
      {briefing.sessions ? (
        <p className="nb-sessions">
          Last session: {briefing.sessions.last}
          <br />
          Next: {briefing.sessions.next} · then {briefing.sessions.cop}
        </p>
      ) : null}
      <OutcomeChips outcomes={briefing.outcomes} sources={sources} />
      <KeyDates briefing={briefing} />
      {sections.map((section) => (
        <section
          key={section.id}
          className={`nb-section${section.id === 'wg_actions' ? ' nb-actions-section' : ''}`}
        >
          <h4 className="nb-section-title">{section.title}</h4>
          {(section.paragraphs || []).map((p, index) => (
            <p className="nb-paragraph" key={index}>
              {p.text}
              <Refs cites={p.cites} sources={sources} />
            </p>
          ))}
          {section.id === 'wg_actions' ? (
            <ActionCards actions={section.actions} sources={sources} />
          ) : null}
        </section>
      ))}
      {sources.length ? (
        <section className="nb-section nb-sources">
          <h4 className="nb-section-title">Sources</h4>
          <ol className="nb-source-list">
            {sources.map((source) => (
              <li key={source.n}>
                {source.url ? (
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.label}
                  </a>
                ) : (
                  source.label
                )}
                {source.kind === 'draft' && !/draft/i.test(source.label)
                  ? ' (draft, not adopted)'
                  : ''}
                {source.kind === 'reporting'
                  ? ' (reporting, not UNFCCC text)'
                  : ''}
                {source.typeLabel && source.kind !== 'reporting'
                  ? ` (${source.typeLabel})`
                  : ''}
                {source.excerpt ? (
                  <blockquote className="nb-excerpt">
                    “{source.excerpt}”
                  </blockquote>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  )
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

const OUTCOME_OPTIONS = [
  ['adopted', 'Adopted'],
  ['draft', 'Draft'],
  ['deferred', 'Deferred'],
  ['no_agreement', 'No agreement'],
]

function OutcomesEditor({ outcomes = [], sources, onChange }) {
  const set = (index, patch) =>
    onChange(
      outcomes.map((outcome, i) =>
        i === index ? { ...outcome, ...patch } : outcome,
      ),
    )
  return (
    <div className="nb-editor-section">
      {outcomes.map((outcome, index) => (
        <div className="nb-edit-card" key={index}>
          <label className="nb-label">
            Outcome {index + 1}
            <textarea
              className="nb-input nb-title-input"
              rows={2}
              maxLength={120}
              value={outcome.label || ''}
              onChange={(e) => set(index, { label: e.target.value })}
            />
          </label>
          <label className="nb-label">
            Status
            <select
              className="nb-input"
              value={outcome.status || 'adopted'}
              onChange={(e) => set(index, { status: e.target.value })}
            >
              {OUTCOME_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <CitePicker
            cites={outcome.cites}
            sources={sources}
            onChange={(cites) => set(index, { cites })}
          />
          <div className="nb-row">
            <Button
              sm
              onClick={() => onChange(outcomes.filter((_, i) => i !== index))}
            >
              Remove
            </Button>
          </div>
        </div>
      ))}
      {outcomes.length < 8 ? (
        <Button
          sm
          onClick={() =>
            onChange([...outcomes, { label: '', status: 'adopted', cites: [] }])
          }
        >
          Add outcome chip
        </Button>
      ) : null}
    </div>
  )
}

function SectionEditor({ section, sources, onChange }) {
  const update = (patch) => onChange({ ...section, ...patch })
  if (section.id === 'wg_actions') {
    const actions = section.actions || []
    const setAction = (index, patch) =>
      update({
        actions: actions.map((a, i) => (i === index ? { ...a, ...patch } : a)),
      })
    return (
      <div className="nb-editor-section">
        {actions.map((action, index) => (
          <div className="nb-edit-card" key={index}>
            <label className="nb-label">
              Action {index + 1}
              <textarea
                className="nb-input nb-title-input"
                rows={2}
                value={action.title}
                onChange={(e) => setAction(index, { title: e.target.value })}
              />
            </label>
            <label className="nb-label">
              What to do
              <textarea
                className="nb-input nb-textarea"
                rows={4}
                value={action.detail}
                onChange={(e) => setAction(index, { detail: e.target.value })}
              />
            </label>
            <label className="nb-label">
              Deadline (optional)
              <input
                className="nb-input"
                type="date"
                value={action.due || ''}
                onChange={(e) =>
                  setAction(index, { due: e.target.value || null })
                }
              />
            </label>
            <label className="nb-label">
              Owner (optional, default Whole WG)
              <input
                className="nb-input"
                type="text"
                maxLength={80}
                value={action.owner || ''}
                placeholder="Whole WG"
                onChange={(e) => setAction(index, { owner: e.target.value })}
              />
            </label>
            <CitePicker
              cites={action.cites}
              sources={sources}
              onChange={(cites) => setAction(index, { cites })}
            />
            <div className="nb-row">
              <Button
                sm
                disabled={index === 0}
                onClick={() => {
                  const next = [...actions]
                  ;[next[index - 1], next[index]] = [
                    next[index],
                    next[index - 1],
                  ]
                  update({ actions: next })
                }}
              >
                Move up
              </Button>
              <Button
                sm
                disabled={actions.length <= 1}
                onClick={() =>
                  update({ actions: actions.filter((_, i) => i !== index) })
                }
              >
                Remove
              </Button>
            </div>
          </div>
        ))}
        <Button
          sm
          onClick={() =>
            update({
              actions: [
                ...actions,
                {
                  title: '',
                  detail: '',
                  due: null,
                  dueLabel: 'No fixed deadline',
                  cites: [],
                },
              ],
            })
          }
        >
          Add action
        </Button>
      </div>
    )
  }
  const paragraphs = section.paragraphs || []
  const setParagraph = (index, patch) =>
    update({
      paragraphs: paragraphs.map((p, i) =>
        i === index ? { ...p, ...patch } : p,
      ),
    })
  return (
    <div className="nb-editor-section">
      {paragraphs.map((p, index) => (
        <div className="nb-edit-card" key={index}>
          <label className="nb-label">
            Paragraph {index + 1}
            <textarea
              className="nb-input nb-textarea"
              rows={6}
              value={p.text}
              onChange={(e) => setParagraph(index, { text: e.target.value })}
            />
          </label>
          <CitePicker
            cites={p.cites}
            sources={sources}
            onChange={(cites) => setParagraph(index, { cites })}
          />
          <Button
            sm
            disabled={paragraphs.length <= 1}
            onClick={() =>
              update({ paragraphs: paragraphs.filter((_, i) => i !== index) })
            }
          >
            Remove paragraph
          </Button>
        </div>
      ))}
      <Button
        sm
        onClick={() =>
          update({ paragraphs: [...paragraphs, { text: '', cites: [] }] })
        }
      >
        Add paragraph
      </Button>
    </div>
  )
}

export function BriefingReview({ candidate, onChanged }) {
  const [mode, setMode] = useState('read')
  const [draft, setDraft] = useState(null)
  const [working, setWorking] = useState(null)
  const [openSection, setOpenSection] = useState('introduction')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)

  useEffect(() => {
    setDraft(null)
    setMode('read')
  }, [candidate.id])

  const current = draft?.briefing || candidate.briefing
  const revision = draft ? draft.revision : candidate.editRevision || 0
  const edited = draft ? draft.edited : candidate.edited

  const loadDraft = async () => {
    const data = await apiGet(
      `/member/collective/candidates/${encodeURIComponent(candidate.id)}/briefing`,
    )
    setDraft(data)
    return data
  }

  const run = async (fn) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await fn()
    } catch (err) {
      setError(err?.message || 'That did not work. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const startEdit = () =>
    run(async () => {
      const data = await loadDraft()
      setWorking(clone(data.briefing))
      setMode('edit')
    })

  const save = () =>
    run(async () => {
      const data = await apiPut(
        `/member/collective/candidates/${encodeURIComponent(candidate.id)}/briefing`,
        { briefing: working, expectedRevision: revision },
      )
      setDraft(data)
      setMode('preview')
      setNotice(
        'Draft saved. Members cannot see it until it is accepted and applied.',
      )
    })

  const reset = () =>
    run(async () => {
      const data = await apiPost(
        `/member/collective/candidates/${encodeURIComponent(candidate.id)}/briefing/reset`,
        {},
      )
      setDraft(data)
      setWorking(clone(data.briefing))
      setNotice('Restored the generated text.')
    })

  const review = (decision) =>
    run(async () => {
      await apiPost(
        `/member/collective/candidates/${encodeURIComponent(candidate.id)}/review`,
        { decision },
      )
      onChanged?.()
    })

  const history = draft?.history || []

  return (
    <div className="nb-review">
      <div className="nb-status-row">
        {edited ? (
          <span className="nb-badge">
            Edited by a reviewer (revision {revision})
          </span>
        ) : (
          <span className="nb-badge nb-badge-muted">Generated text</span>
        )}
        {candidate.state === 'accepted' ? (
          <span className="nb-badge">Accepted, waiting to be applied</span>
        ) : null}
      </div>

      {mode === 'edit' && working ? (
        <div className="nb-editor">
          <div
            className="nb-tabs"
            role="tablist"
            aria-label="Briefing sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={openSection === 'outcomes'}
              className={`nb-tab${openSection === 'outcomes' ? ' is-active' : ''}`}
              onClick={() => setOpenSection('outcomes')}
            >
              Outcome chips
            </button>
            {working.sections.map((section) => (
              <button
                type="button"
                role="tab"
                key={section.id}
                aria-selected={openSection === section.id}
                className={`nb-tab${openSection === section.id ? ' is-active' : ''}`}
                onClick={() => setOpenSection(section.id)}
              >
                {section.id === 'introduction'
                  ? 'Introduction'
                  : section.id === 'last_session'
                    ? 'Last session'
                    : section.id === 'next_session'
                      ? 'Next session'
                      : 'What the WG should do'}
              </button>
            ))}
          </div>
          {openSection === 'outcomes' ? (
            <div>
              <h4 className="nb-section-title">Outcome chips</h4>
              <OutcomesEditor
                outcomes={working.outcomes || []}
                sources={working.sources || []}
                onChange={(outcomes) => setWorking({ ...working, outcomes })}
              />
            </div>
          ) : null}
          {working.sections
            .filter((section) => section.id === openSection)
            .map((section) => (
              <div key={section.id}>
                <h4 className="nb-section-title">{section.title}</h4>
                <SectionEditor
                  section={section}
                  sources={working.sources || []}
                  onChange={(next) =>
                    setWorking({
                      ...working,
                      sections: working.sections.map((s) =>
                        s.id === next.id ? next : s,
                      ),
                    })
                  }
                />
              </div>
            ))}
          <p className="nb-hint">
            Sources stay attached to the briefing. Tick the sources each
            paragraph relies on.
          </p>
          <div className="nb-row nb-sticky">
            <Button variant="primary" sm disabled={busy} onClick={save}>
              Save draft
            </Button>
            <Button
              sm
              disabled={busy}
              onClick={() => {
                setWorking(null)
                setMode('read')
              }}
            >
              Cancel
            </Button>
            {edited ? (
              <Button sm disabled={busy} onClick={reset}>
                Restore generated text
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {mode === 'preview' ? (
            <p className="nb-hint">
              Preview of the saved draft as members will see it.
            </p>
          ) : null}
          <BriefingView briefing={current} />
        </>
      )}

      {notice ? (
        <p className="nb-notice" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="nb-error" role="alert">
          {error}
        </p>
      ) : null}

      {history.length ? (
        <details className="nb-history">
          <summary>Edit history ({history.length})</summary>
          <ul>
            {history.map((entry) => (
              <li key={entry.revision}>
                Revision {entry.revision}: {entry.editorName},{' '}
                {new Date(entry.editedAt).toLocaleString('en-GB', {
                  timeZone: 'Europe/London',
                })}
                {entry.changedSections?.length
                  ? ` · changed ${entry.changedSections.join(', ').replace(/_/g, ' ')}`
                  : ''}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {mode !== 'edit' ? (
        <div className="nb-row">
          {candidate.canEdit ? (
            <Button sm disabled={busy} onClick={startEdit}>
              {edited ? 'Edit draft' : 'Edit text'}
            </Button>
          ) : null}
          {candidate.canEdit && mode !== 'preview' ? (
            <Button
              sm
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await loadDraft()
                  setMode('preview')
                })
              }
            >
              Preview
            </Button>
          ) : null}
          {candidate.canReview ? (
            <>
              <Button
                variant="primary"
                sm
                disabled={busy}
                onClick={() => review('accept')}
              >
                {edited ? 'Accept edited briefing' : 'Accept'}
              </Button>
              <Button sm disabled={busy} onClick={() => review('reject')}>
                Reject
              </Button>
            </>
          ) : null}
          {candidate.canApply ? (
            <Button
              variant="primary"
              sm
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await apiPost(
                    `/member/collective/candidates/${encodeURIComponent(candidate.id)}/apply`,
                    {},
                  )
                  onChanged?.()
                })
              }
            >
              Apply to briefing
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
