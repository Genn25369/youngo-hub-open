import { useEffect, useRef, useState } from 'react'
import { useConsultationDraft } from './Drafts.jsx'
import { A, Button } from '../../components/ui.jsx'
import { apiDelete, apiPut } from '../../lib/api.js'
import {
  GOAL_AREAS,
  INDEPENDENT_ORGANIZATION,
  MAX_RANKED,
  MAX_REFORMS,
  QUARTERS,
  QUESTIONS,
  REFORMS,
  REGIONS,
  REVIEW_CHOICES,
  STATUS_2026_LABELS,
  WORKING_GROUPS,
  YOUNGO_2027_PATH,
  goalAreaTitle,
  validateAnswers,
  validateTags,
} from '../../../shared/youngo2027.js'

const SECTIONS = [
  ['tags', 'Your tags'],
  ['priorities', 'Priorities'],
  ['reforms', 'Reforms'],
  ['review', 'Review of 2026'],
  ['area', 'Your area'],
  ['contribute', 'Contribute'],
]
const prompt = (key) => QUESTIONS.find((q) => q.key === key)?.prompt || ''

function initialTags(data) {
  const source = data.participant?.tags || data.prefill || {}
  return {
    organization: source.organization || '',
    wgs: source.wgs || [],
    region: source.region || '',
    mapa: Boolean(source.mapa),
    showName: Boolean(source.showName),
    under18:
      source.under18 === true ? true : source.under18 === false ? false : null,
  }
}

function initialAnswers(data) {
  const a = data.answers || {}
  return {
    b1: a.b1 || [],
    b2: a.b2 || '',
    c1: a.c1 || [],
    c2: a.c2 ?? '',
    d1: a.d1 || {},
    e1: a.e1 || { area: '', plan: '', needs: '', owner: '', quarter: '' },
    e2: a.e2 || '',
    f1: a.f1 || [],
  }
}

function toggle(list, value, max = Infinity) {
  if (list.includes(value)) return list.filter((item) => item !== value)
  if (list.length >= max) return list
  return [...list, value]
}

function FieldError({ name, message }) {
  return message ? (
    <p
      id={'y27-error-' + name}
      className="y27Error y27FieldError"
      tabIndex={-1}
    >
      {message}
    </p>
  ) : null
}

export function ConsultationForm({ data, tagsOnly, onSaved, onTagsConfirmed }) {
  const writable = data.access.canWrite
  const mandateHolder = data.access.mandateHolder
  const formRef = useRef(null)
  const lockedUnder18 = Boolean(
    data.participant?.tags?.lockedUnder18 || data.prefill?.lockedUnder18,
  )
  const {
    value: tags,
    dirty: tagsDirty,
    edit: setTags,
    clear: clearTags,
  } = useConsultationDraft(data.cycle.id, 'tags', initialTags(data), writable, {
    showReadOnlyDraft: true,
  })
  const {
    value: answers,
    dirty: answersDirty,
    edit: setAnswers,
    clear: clearAnswers,
  } = useConsultationDraft(
    data.cycle.id,
    'answers',
    initialAnswers(data),
    writable,
    { showReadOnlyDraft: true },
  )
  const [fields, setFields] = useState({})
  const [feedback, setFeedback] = useState(null)
  const [busy, setBusy] = useState(false)

  const dirty = tagsDirty || (!tagsOnly && answersDirty)
  const currentFeedback = feedback?.tagsOnly === tagsOnly ? feedback : null
  const defaultStatus = data.participant?.submittedAt
    ? 'Input saved'
    : 'Input not yet submitted'
  const saveStatus = busy
    ? 'Saving…'
    : currentFeedback?.error
      ? currentFeedback.text
      : dirty
        ? 'Unsaved changes'
        : currentFeedback?.text || (tagsOnly ? '' : defaultStatus)

  useEffect(() => {
    if (!Object.keys(fields).length || formRef.current?.closest('[hidden]'))
      return
    const errors = formRef.current?.querySelectorAll('.y27FieldError') || []
    const firstError = Array.from(errors).find(
      (error) => !error.closest('[hidden]'),
    )
    firstError?.focus({ preventScroll: true })
    firstError?.scrollIntoView({ block: 'center' })
  }, [fields])

  const setTag = (key, value) => setTags((t) => ({ ...t, [key]: value }))
  const setAnswer = (key, value) => setAnswers((a) => ({ ...a, [key]: value }))

  async function save(event) {
    event.preventDefault()
    if (!writable || busy) return
    setBusy(true)
    setFeedback(null)
    setFields({})
    try {
      const endpoint = tagsOnly ? '/tags' : '/response'
      const result = await apiPut(
        '/member/youngo-2027' + endpoint,
        tagsOnly ? { tags } : { tags, answers },
      )
      clearTags()
      if (!tagsOnly) {
        clearAnswers()
        setFeedback({ text: 'Input saved.', tagsOnly })
      }
      onSaved(result)
      if (tagsOnly && window.location.pathname === YOUNGO_2027_PATH + '/tags')
        onTagsConfirmed()
    } catch (error) {
      setFields(error.fields || {})
      setFeedback({ text: error.message, error: true, tagsOnly })
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (
      !window.confirm(
        'Delete your form answers? Your tags stay so your proposals keep them.',
      )
    )
      return
    setBusy(true)
    try {
      const result = await apiDelete('/member/youngo-2027/response')
      clearTags()
      clearAnswers()
      setFeedback({ text: 'Your form answers were deleted.', tagsOnly: false })
      onSaved(result)
    } catch (error) {
      setFeedback({ text: error.message, error: true, tagsOnly: false })
    } finally {
      setBusy(false)
    }
  }

  const requiredAnswers = validateAnswers(answers, { mandateHolder }).fields
  const requiredSections = [
    validateTags(tags, { accountUnder18: lockedUnder18 }).ok,
    !requiredAnswers.b1,
    !requiredAnswers.c1,
  ]
  if (mandateHolder) requiredSections.push(!requiredAnswers.e1)

  const ranked = answers.b1
  const move = (index, delta) => {
    const next = [...ranked]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    setAnswer('b1', next)
  }

  return (
    <form
      ref={formRef}
      className="y27Form"
      onSubmit={save}
      noValidate
      aria-busy={busy}
    >
      <fieldset className="stack y27FormFields" disabled={!writable || busy}>
        {!writable && (
          <p className="meta">
            {dirty
              ? 'Input is closed. Your unsent changes are still visible in this tab.'
              : 'The form is read-only in this phase.'}
          </p>
        )}
        {tagsOnly ? (
          <p className="meta">
            Confirm how your contributions are attributed so you can post and
            comment. This takes about a minute.
          </p>
        ) : (
          <>
            <p className="meta">
              Allow about 10 minutes. {requiredSections.filter(Boolean).length}{' '}
              of {requiredSections.length} required sections ready.
            </p>
            <nav
              className="y27FormLinks"
              aria-label="Jump to a question section"
            >
              {SECTIONS.map(([id, label]) => (
                <a key={id} href={'#y27-' + id}>
                  {label}
                </a>
              ))}
            </nav>
          </>
        )}

        <section id="y27-tags" className="card cardTight stack y27FormSection">
          {!tagsOnly && (
            <h3>
              Your tags <span className="meta">Required</span>
            </h3>
          )}
          <p className="meta">
            Every answer, proposal and comment carries these tags. Your name is
            shown only if you tick "Show my name".
          </p>
          <label className="field">
            <span>Organization</span>
            <input
              className="input"
              list="y27-orgs"
              value={tags.organization}
              onChange={(e) => setTag('organization', e.target.value)}
              placeholder="Enter your organization"
              required
              aria-invalid={Boolean(fields.organization)}
              aria-describedby={
                fields.organization ? 'y27-error-organization' : undefined
              }
            />
            <datalist id="y27-orgs">
              <option value={INDEPENDENT_ORGANIZATION} />
            </datalist>
            <FieldError name="organization" message={fields.organization} />
          </label>
          {!tags.organization && writable && (
            <div className="y27Row">
              <Button
                sm
                variant="ghost"
                onClick={() => setTag('organization', INDEPENDENT_ORGANIZATION)}
              >
                Use {INDEPENDENT_ORGANIZATION.toLowerCase()}
              </Button>
            </div>
          )}
          <details className="field">
            <summary className="y27Disclosure">
              Working groups (optional)
              {tags.wgs.length > 0
                ? ' · ' + tags.wgs.length + ' selected'
                : null}
            </summary>
            <p className="meta">Choose up to six.</p>
            <div className="y27Checks">
              {WORKING_GROUPS.map((wg) => (
                <label key={wg.slug} className="y27Check">
                  <input
                    type="checkbox"
                    checked={tags.wgs.includes(wg.slug)}
                    disabled={
                      tags.wgs.length >= 6 && !tags.wgs.includes(wg.slug)
                    }
                    onChange={() => setTag('wgs', toggle(tags.wgs, wg.slug, 6))}
                  />
                  {wg.name}
                </label>
              ))}
            </div>
          </details>
          <label className="field">
            <span>Region</span>
            <select
              className="input"
              value={tags.region}
              required
              aria-invalid={Boolean(fields.region)}
              aria-describedby={fields.region ? 'y27-error-region' : undefined}
              onChange={(e) => setTag('region', e.target.value)}
            >
              <option value="">Choose your region</option>
              {REGIONS.map((region) => (
                <option key={region}>{region}</option>
              ))}
            </select>
            <FieldError name="region" message={fields.region} />
          </label>
          <label className="y27Check">
            <input
              type="checkbox"
              checked={tags.mapa}
              onChange={(e) => setTag('mapa', e.target.checked)}
            />
            I am from a MAPA country (Most Affected People and Areas)
          </label>
          <fieldset
            className="field y27FormFields"
            aria-describedby={fields.under18 ? 'y27-error-under18' : undefined}
          >
            <legend>Are you under 18? (required)</legend>
            <div className="y27Row">
              <label className="y27Check">
                <input
                  type="radio"
                  name="y27-under18"
                  checked={tags.under18 === true}
                  onChange={() =>
                    setTags((t) => ({ ...t, under18: true, showName: false }))
                  }
                />
                Yes
              </label>
              <label className="y27Check">
                <input
                  type="radio"
                  name="y27-under18"
                  disabled={lockedUnder18}
                  checked={tags.under18 === false}
                  onChange={() => setTag('under18', false)}
                />
                No
              </label>
            </div>
            {tags.under18 && (
              <p className="meta">
                Safeguarding applies: your name is never shown, your
                organization is hidden from other members, and your posts are
                reviewed before they appear.
              </p>
            )}
            <FieldError name="under18" message={fields.under18} />
          </fieldset>
          <label className="y27Check">
            <input
              type="checkbox"
              disabled={tags.under18 !== false}
              checked={tags.showName && tags.under18 === false}
              onChange={(e) => setTag('showName', e.target.checked)}
            />
            Show my name on my input (off by default)
          </label>
        </section>

        <div className="stack y27Questions" hidden={tagsOnly}>
          <section
            id="y27-priorities"
            className="card cardTight stack y27FormSection"
          >
            <h3>
              Priorities <span className="meta">Required</span>
            </h3>
            <fieldset
              className="field y27FormFields"
              aria-describedby={fields.b1 ? 'y27-error-b1' : undefined}
            >
              <legend>
                {prompt('b1')} (required, {ranked.length}/{MAX_RANKED})
              </legend>
              <ol className="stack">
                {ranked.map((key, index) => (
                  <li key={key} className="y27Rank">
                    <strong>
                      {index + 1}. {goalAreaTitle(key)}
                    </strong>
                    <div className="y27Row">
                      <Button
                        sm
                        onClick={() => move(index, -1)}
                        disabled={index === 0}
                        aria-label={'Move ' + goalAreaTitle(key) + ' up'}
                      >
                        ↑
                      </Button>
                      <Button
                        sm
                        onClick={() => move(index, 1)}
                        disabled={index === ranked.length - 1}
                        aria-label={'Move ' + goalAreaTitle(key) + ' down'}
                      >
                        ↓
                      </Button>
                      <Button
                        sm
                        onClick={() =>
                          setAnswer(
                            'b1',
                            ranked.filter((k) => k !== key),
                          )
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
              {ranked.length < MAX_RANKED && (
                <div className="y27Row">
                  {GOAL_AREAS.filter((area) => !ranked.includes(area.key)).map(
                    (area) => (
                      <Button
                        sm
                        key={area.key}
                        onClick={() => setAnswer('b1', [...ranked, area.key])}
                      >
                        + {area.title}
                      </Button>
                    ),
                  )}
                </div>
              )}
              <FieldError name="b1" message={fields.b1} />
            </fieldset>
            <label className="field">
              <span>{prompt('b2')}</span>
              <textarea
                className="input textarea"
                rows="3"
                value={answers.b2}
                onChange={(e) => setAnswer('b2', e.target.value)}
              />
            </label>
          </section>

          <section
            id="y27-reforms"
            className="card cardTight stack y27FormSection"
          >
            <h3>
              Reforms <span className="meta">Required</span>
            </h3>
            <fieldset
              className="field y27FormFields"
              aria-describedby={fields.c1 ? 'y27-error-c1' : undefined}
            >
              <legend>
                {prompt('c1')} (required, {answers.c1.length}/{MAX_REFORMS})
              </legend>
              <div className="y27Checks">
                {REFORMS.map((reform) => (
                  <label key={reform.key} className="y27Check">
                    <input
                      type="checkbox"
                      checked={answers.c1.includes(reform.key)}
                      disabled={
                        answers.c1.length === MAX_REFORMS &&
                        !answers.c1.includes(reform.key)
                      }
                      onChange={() =>
                        setAnswer(
                          'c1',
                          toggle(answers.c1, reform.key, MAX_REFORMS),
                        )
                      }
                    />
                    <span>
                      {reform.title}
                      <br />
                      <small className="meta">
                        {STATUS_2026_LABELS[reform.status2026] ||
                          'No 2026 status recorded'}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
              <FieldError name="c1" message={fields.c1} />
            </fieldset>
            <fieldset
              className="field y27FormFields"
              aria-describedby={fields.c2 ? 'y27-error-c2' : undefined}
            >
              <legend>{prompt('c2')}</legend>
              <div className="y27Row">
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} className="y27Check">
                    <input
                      type="radio"
                      name="y27-c2"
                      checked={Number(answers.c2) === n}
                      onChange={() => setAnswer('c2', n)}
                    />
                    {n}
                  </label>
                ))}
                <Button sm onClick={() => setAnswer('c2', '')}>
                  Clear
                </Button>
              </div>
              <FieldError name="c2" message={fields.c2} />
            </fieldset>
          </section>

          <section
            id="y27-review"
            className="card cardTight stack y27FormSection"
          >
            <h3>Review of 2026</h3>
            <p>{prompt('d1')}</p>
            <table className="y27Grid">
              <thead>
                <tr>
                  <th scope="col">Goal area</th>
                  <th scope="col">Your choice</th>
                </tr>
              </thead>
              <tbody>
                {GOAL_AREAS.map((area) => (
                  <tr key={area.key}>
                    <th scope="row">{area.title}</th>
                    <td>
                      <select
                        className="input"
                        aria-label={'Review ' + area.title}
                        value={answers.d1[area.key] || ''}
                        onChange={(e) => {
                          const next = { ...answers.d1 }
                          if (e.target.value) next[area.key] = e.target.value
                          else delete next[area.key]
                          setAnswer('d1', next)
                        }}
                      >
                        <option value="">No answer</option>
                        {REVIEW_CHOICES.map((choice) => (
                          <option key={choice} value={choice}>
                            {choice[0].toUpperCase() + choice.slice(1)}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section
            id="y27-area"
            className="card cardTight stack y27FormSection"
          >
            <h3>
              Your area{' '}
              {data.access.mandateHolder && (
                <span className="meta">Required</span>
              )}
            </h3>
            <p>
              {prompt('e1')}{' '}
              {data.access.mandateHolder ? (
                <strong>Required for you as a mandate holder.</strong>
              ) : (
                <span className="meta">
                  Optional for members; required for WG CPs and FPs.
                </span>
              )}
            </p>
            <label className="field">
              <span>Area (WG, team or mandate)</span>
              <input
                className="input"
                value={answers.e1.area}
                onChange={(e) =>
                  setAnswer('e1', { ...answers.e1, area: e.target.value })
                }
              />
            </label>
            <label className="field">
              <span>What we plan to do</span>
              <textarea
                className="input textarea"
                rows="3"
                aria-invalid={Boolean(fields.e1)}
                aria-describedby={fields.e1 ? 'y27-error-e1' : undefined}
                value={answers.e1.plan}
                onChange={(e) =>
                  setAnswer('e1', { ...answers.e1, plan: e.target.value })
                }
              />
              <FieldError name="e1" message={fields.e1} />
            </label>
            <label className="field">
              <span>What we need from YOUNGO</span>
              <textarea
                className="input textarea"
                rows="2"
                value={answers.e1.needs}
                onChange={(e) =>
                  setAnswer('e1', { ...answers.e1, needs: e.target.value })
                }
              />
            </label>
            <div className="y27Row">
              <label className="field">
                <span>Who owns it</span>
                <input
                  className="input"
                  value={answers.e1.owner}
                  onChange={(e) =>
                    setAnswer('e1', { ...answers.e1, owner: e.target.value })
                  }
                />
              </label>
              <label className="field">
                <span>When</span>
                <select
                  className="input"
                  value={answers.e1.quarter}
                  onChange={(e) =>
                    setAnswer('e1', { ...answers.e1, quarter: e.target.value })
                  }
                >
                  <option value="">Choose</option>
                  {QUARTERS.map((q) => (
                    <option key={q}>{q}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field">
              <span>{prompt('e2')}</span>
              <textarea
                className="input textarea"
                rows="3"
                value={answers.e2}
                onChange={(e) => setAnswer('e2', e.target.value)}
              />
            </label>
          </section>

          <section
            id="y27-contribute"
            className="card cardTight stack y27FormSection"
          >
            <h3>Contribute</h3>
            <div className="field">
              <span>{prompt('f1')}</span>
              <div className="y27Checks">
                {GOAL_AREAS.map((area) => (
                  <label key={area.key} className="y27Check">
                    <input
                      type="checkbox"
                      checked={answers.f1.includes(area.key)}
                      onChange={() =>
                        setAnswer('f1', toggle(answers.f1, area.key))
                      }
                    />
                    {area.title}
                  </label>
                ))}
              </div>
            </div>
          </section>
        </div>
      </fieldset>
      {writable && (
        <div className="y27SaveBar">
          <div>
            <p
              role="status"
              className={currentFeedback?.error ? 'y27Error' : undefined}
            >
              {saveStatus}
            </p>
            {dirty && !busy && !currentFeedback?.error && (
              <p className="meta">Draft kept in this tab until you submit.</p>
            )}
            {!dirty && !tagsOnly && data.participant?.submittedAt && (
              <p className="meta">
                Last saved{' '}
                {new Date(data.participant.submittedAt).toLocaleString()}.
              </p>
            )}
          </div>
          <div className="y27Row">
            <Button type="submit" variant="primary" disabled={busy}>
              {tagsOnly ? 'Confirm my tags' : 'Save my input'}
            </Button>
            {tagsOnly && (
              <A
                className="btn btn-ghost"
                href={YOUNGO_2027_PATH + '/proposals'}
              >
                Back to proposals
              </A>
            )}
            {!tagsOnly && data.participant?.submittedAt && (
              <Button variant="ghost" onClick={remove} disabled={busy}>
                Delete my answers
              </Button>
            )}
          </div>
        </div>
      )}
    </form>
  )
}
