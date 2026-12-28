import { useState } from 'react'
import { apiPatch, apiPost } from '../lib/api.js'
import { Button, ErrorCard, Section, StatusChip } from './ui.jsx'

function emptyStep() {
  return { step: '', body: '' }
}
function emptyPriority() {
  return { title: '', group: '', body: '' }
}
function emptyArchive() {
  return { year: '', edition: '', host: '', links: [{ label: '', url: '' }] }
}

function fromPage(page) {
  return {
    year: page?.year || 2027,
    edition: page?.edition || '',
    title: page?.title || '',
    location: page?.location || '',
    targetSession: page?.targetSession || '',
    intro: page?.intro || '',
    note: page?.note || '',
    fullUrl: page?.fullUrl || '',
    inputsUrl: page?.inputsUrl || '',
    inputsDeadlineAt: page?.inputsDeadlineAt || '',
    releaseUrl: page?.releaseUrl || '',
    process: page?.process?.length
      ? page.process.map((item) => ({ ...item }))
      : [emptyStep()],
    priorities: page?.priorities?.length
      ? page.priorities.map((item) => ({ ...item }))
      : [emptyPriority()],
    archive: page?.archive?.length
      ? page.archive.map((item) => ({
          ...item,
          links: item.links?.length
            ? item.links.map((link) => ({ ...link }))
            : [{ label: '', url: '' }],
        }))
      : [emptyArchive()],
  }
}

function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}

export function GysPageEditor({ page, updates, onSaved }) {
  const [draft, setDraft] = useState(() => fromPage(page))
  const [update, setUpdate] = useState({ title: '', body: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [message, setMessage] = useState(null)

  const setField = (key, value) =>
    setDraft((current) => ({ ...current, [key]: value }))
  const setList = (key, index, patch) =>
    setDraft((current) => ({
      ...current,
      [key]: current[key].map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    }))

  async function publishPage() {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const payload = {
        ...draft,
        year: Number(draft.year),
        inputsDeadlineAt: draft.inputsDeadlineAt || null,
        process: draft.process.filter((item) => item.step && item.body),
        priorities: draft.priorities.filter((item) => item.title && item.body),
        archive: draft.archive
          .filter((item) => item.edition && item.year)
          .map((item) => ({
            ...item,
            year: Number(item.year),
            links: (item.links || []).filter((link) => link.label && link.url),
          })),
      }
      await apiPatch('/member/team/gys/page', { page: payload })
      setMessage('The public statement page is now live.')
      onSaved?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function publishUpdate() {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      await apiPost('/member/team/gys/updates', update)
      setUpdate({ title: '', body: '' })
      setMessage('The process update is now live.')
      onSaved?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function unpublish(id) {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      await apiPatch(`/member/team/gys/updates/${id}`, {
        status: 'unpublished',
      })
      setMessage('That update is no longer public.')
      onSaved?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Section label="Public statement page">
        <div className="card stack">
          <p className="meta">
            gys.youngohub.org stays the 2026 statement. Publishing here updates
            /gys and /about/gys. While this cycle is still in planning, with no
            priorities and no inputs link, those pages keep the 2026 statement.
            Every change is recorded in the audit log.
          </p>
          {error && <ErrorCard message={error} />}
          {message && <p className="meta">{message}</p>}
          <div className="formGrid">
            <Field label="Title">
              <input
                className="input"
                value={draft.title}
                onChange={(event) => setField('title', event.target.value)}
              />
            </Field>
            <Field label="Edition">
              <input
                className="input"
                value={draft.edition}
                onChange={(event) => setField('edition', event.target.value)}
              />
            </Field>
            <Field label="Year">
              <input
                className="input"
                type="number"
                value={draft.year}
                onChange={(event) => setField('year', event.target.value)}
              />
            </Field>
            <Field label="Location">
              <input
                className="input"
                value={draft.location}
                onChange={(event) => setField('location', event.target.value)}
              />
            </Field>
            <Field label="Climate conference">
              <input
                className="input"
                value={draft.targetSession}
                onChange={(event) =>
                  setField('targetSession', event.target.value)
                }
              />
            </Field>
            <Field label="Statement link">
              <input
                className="input"
                value={draft.fullUrl}
                onChange={(event) => setField('fullUrl', event.target.value)}
              />
            </Field>
            <Field label="Inputs form link">
              <input
                className="input"
                value={draft.inputsUrl}
                onChange={(event) => setField('inputsUrl', event.target.value)}
              />
            </Field>
            <Field label="Inputs close (ISO time, optional)">
              <input
                className="input"
                value={draft.inputsDeadlineAt}
                onChange={(event) =>
                  setField('inputsDeadlineAt', event.target.value)
                }
              />
            </Field>
            <Field label="Background link">
              <input
                className="input"
                value={draft.releaseUrl}
                onChange={(event) => setField('releaseUrl', event.target.value)}
              />
            </Field>
          </div>
          <Field label="Introduction">
            <textarea
              className="input textarea"
              rows="4"
              value={draft.intro}
              onChange={(event) => setField('intro', event.target.value)}
            />
          </Field>
          <Field label="Process note">
            <textarea
              className="input textarea"
              rows="3"
              value={draft.note}
              onChange={(event) => setField('note', event.target.value)}
            />
          </Field>
          <h3>Process steps</h3>
          {draft.process.map((item, index) => (
            <div key={index} className="cardTight stack">
              <input
                className="input"
                placeholder="Step title"
                aria-label={`Step ${index + 1} title`}
                value={item.step}
                onChange={(event) =>
                  setList('process', index, { step: event.target.value })
                }
              />
              <textarea
                className="input textarea"
                rows="2"
                placeholder="What happens in this step"
                aria-label={`Step ${index + 1} description`}
                value={item.body}
                onChange={(event) =>
                  setList('process', index, { body: event.target.value })
                }
              />
            </div>
          ))}
          <Button
            sm
            variant="secondary"
            onClick={() =>
              setDraft((current) => ({
                ...current,
                process: [...current.process, emptyStep()],
              }))
            }
          >
            Add a step
          </Button>
          <h3>Policy priorities</h3>
          {draft.priorities.map((item, index) => (
            <div key={index} className="cardTight stack">
              <input
                className="input"
                placeholder="Priority title"
                aria-label={`Priority ${index + 1} title`}
                value={item.title}
                onChange={(event) =>
                  setList('priorities', index, { title: event.target.value })
                }
              />
              <input
                className="input"
                placeholder="Group, for example Climate ambition"
                aria-label={`Priority ${index + 1} group`}
                value={item.group}
                onChange={(event) =>
                  setList('priorities', index, { group: event.target.value })
                }
              />
              <textarea
                className="input textarea"
                rows="2"
                aria-label={`Priority ${index + 1} description`}
                value={item.body}
                onChange={(event) =>
                  setList('priorities', index, { body: event.target.value })
                }
              />
            </div>
          ))}
          <Button
            sm
            variant="secondary"
            onClick={() =>
              setDraft((current) => ({
                ...current,
                priorities: [...current.priorities, emptyPriority()],
              }))
            }
          >
            Add a priority
          </Button>
          <h3>Previous statements</h3>
          {draft.archive.map((item, index) => (
            <div key={index} className="cardTight stack">
              <input
                className="input"
                placeholder="Year"
                aria-label={`Statement ${index + 1} year`}
                value={item.year}
                onChange={(event) =>
                  setList('archive', index, { year: event.target.value })
                }
              />
              <input
                className="input"
                placeholder="Edition"
                aria-label={`Statement ${index + 1} edition`}
                value={item.edition}
                onChange={(event) =>
                  setList('archive', index, { edition: event.target.value })
                }
              />
              <input
                className="input"
                placeholder="Host or conference"
                aria-label={`Statement ${index + 1} host or conference`}
                value={item.host}
                onChange={(event) =>
                  setList('archive', index, { host: event.target.value })
                }
              />
              {(item.links || []).map((link, linkIndex) => (
                <div key={linkIndex} className="rowGap">
                  <input
                    className="input"
                    placeholder="Link label"
                    aria-label={`Statement ${index + 1}, link ${linkIndex + 1} label`}
                    value={link.label}
                    onChange={(event) => {
                      const links = (item.links || []).map((entry, i) =>
                        i === linkIndex
                          ? { ...entry, label: event.target.value }
                          : entry,
                      )
                      setList('archive', index, { links })
                    }}
                  />
                  <input
                    className="input"
                    placeholder="https://"
                    aria-label={`Statement ${index + 1}, link ${linkIndex + 1} address`}
                    value={link.url}
                    onChange={(event) => {
                      const links = (item.links || []).map((entry, i) =>
                        i === linkIndex
                          ? { ...entry, url: event.target.value }
                          : entry,
                      )
                      setList('archive', index, { links })
                    }}
                  />
                </div>
              ))}
            </div>
          ))}
          <Button variant="primary" disabled={busy} onClick={publishPage}>
            Publish page
          </Button>
        </div>
      </Section>
      <Section label="Process updates">
        <div className="card stack">
          <p className="meta">
            Post a short update about this cycle. It appears on /gys and
            /about/gys when this cycle is the statement on display.
          </p>
          <Field label="Update title">
            <input
              className="input"
              value={update.title}
              onChange={(event) =>
                setUpdate((current) => ({
                  ...current,
                  title: event.target.value,
                }))
              }
            />
          </Field>
          <Field label="Update">
            <textarea
              className="input textarea"
              rows="4"
              value={update.body}
              onChange={(event) =>
                setUpdate((current) => ({
                  ...current,
                  body: event.target.value,
                }))
              }
            />
          </Field>
          <Button variant="primary" disabled={busy} onClick={publishUpdate}>
            Publish update
          </Button>
          {(updates || []).map((item) => (
            <article key={item.id} className="cardTight rowGap">
              <div>
                <strong>{item.title}</strong>
                <p className="meta">{item.body}</p>
              </div>
              <StatusChip status={item.status} />
              {item.status === 'published' && (
                <Button
                  sm
                  variant="secondary"
                  disabled={busy}
                  onClick={() => unpublish(item.id)}
                >
                  Unpublish
                </Button>
              )}
            </article>
          ))}
        </div>
      </Section>
    </>
  )
}
