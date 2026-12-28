import { useMemo, useRef, useState } from 'react'
import {
  TbPhoto as Photo,
  TbPlus as Plus,
  TbTrash as Trash,
  TbX as Remove,
} from 'react-icons/tb'
import { SidePanel } from '../../components/SidePanel.tsx'
import { Button, ErrorCard } from '../../components/ui.jsx'
import {
  DatePicker,
  FieldError,
  SearchableSelect,
} from '../../components/FormControls.jsx'
import { apiPatch, apiPost, apiPostFile } from '../../lib/api.js'
import { PhotoPrepError, preparePhoto } from '../../lib/photoPrep.js'
import {
  ALLOWLIST_LABEL,
  DEFAULT_DURATION,
  DESCRIPTION_MAX,
  GROUP_EMAILS_PER_DAY,
  POSTER_MAX_BYTES,
  SESSION_DURATIONS,
  TITLE_MAX,
  registerLinkStatus,
} from '../../../shared/cpSessions.js'
import {
  EMOJI_SUGGESTIONS,
  LAYOUT_LIMITS,
  TEMPLATES,
  defaultSignOff,
  splitAnnouncement,
} from '../../../shared/sessionLayout.js'
import { previewLines, timeZoneOptions } from './sessionTime.js'
import { SessionPreview } from './SessionPreview.jsx'

const POSTER_TYPES = 'image/jpeg,image/png,image/webp'
let rowId = 0
const newRow = (emoji = '', text = '') => ({ key: ++rowId, emoji, text })

function emptyForm(groupName) {
  return {
    template: 'energy',
    hook: '',
    intro: '',
    agenda: [newRow(), newRow(), newRow()],
    closing: '',
    signOff: defaultSignOff(groupName),
    title: '',
    description: '',
    date: '',
    time: '',
    timeZone: 'UTC',
    durationMinutes: DEFAULT_DURATION,
    registerUrl: '',
    imageUrl: '',
    notifyEveryone: false,
  }
}

function fromSession(session, groupName) {
  const layout = session.layout
  return {
    ...emptyForm(groupName),
    template: layout ? 'energy' : 'blank',
    hook: layout?.hook || '',
    intro: layout?.intro || '',
    agenda: layout?.agenda?.length
      ? layout.agenda.map((a) => newRow(a.emoji, a.text))
      : [newRow()],
    closing: layout?.closing || '',
    signOff: layout?.signOff || defaultSignOff(groupName),
    title: session.title,
    description: session.description || '',
    date: session.date,
    time: session.time,
    timeZone: session.timeZone,
    durationMinutes: session.durationMinutes,
    registerUrl: session.registerUrl,
    imageUrl: session.imageUrl || '',
    notifyEveryone: ['requested', 'approved'].includes(session.notifyEveryone),
  }
}

function layoutOf(form) {
  if (form.template === 'blank') return { template: 'blank' }
  return {
    template: 'energy',
    hook: form.hook,
    intro: form.intro,
    agenda: form.agenda.map(({ emoji, text }) => ({ emoji, text })),
    closing: form.closing,
    signOff: form.signOff,
  }
}

function durationLabel(minutes) {
  if (minutes < 60) return `${minutes} minutes`
  const hours = minutes / 60
  return `${hours} hour${hours === 1 ? '' : 's'}`
}

function EmojiPicker({ onPick }) {
  return (
    <details className="cpEmoji">
      <summary aria-label="Pick an emoji">😀</summary>
      <div className="cpEmojiGrid" role="listbox" aria-label="Emoji">
        {EMOJI_SUGGESTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            role="option"
            aria-selected="false"
            onClick={(event) => {
              onPick(emoji)
              event.currentTarget.closest('details').open = false
            }}
          >
            {emoji}
          </button>
        ))}
      </div>
    </details>
  )
}

export function SessionForm({ slug, groupName, session, onClose, onSaved }) {
  const editing = Boolean(session)
  const live = session?.status === 'published'
  const [form, setForm] = useState(() =>
    session ? fromSession(session, groupName) : emptyForm(groupName),
  )
  const [fields, setFields] = useState({})
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [posterBusy, setPosterBusy] = useState(false)
  const [linkTouched, setLinkTouched] = useState(editing)
  const [tab, setTab] = useState('edit')
  const [paste, setPaste] = useState('')
  const [pasteReport, setPasteReport] = useState(null)
  const [undo, setUndo] = useState(null)
  const fileRef = useRef(null)
  const zones = useMemo(() => timeZoneOptions(), [])
  const preview = previewLines(form)
  const link = registerLinkStatus(form.registerUrl)
  const templated = form.template !== 'blank'
  const set = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    setFields((current) => ({ ...current, [key]: undefined }))
  }
  const setRow = (key, patch) =>
    setForm((current) => ({
      ...current,
      agenda: current.agenda.map((row) =>
        row.key === key ? { ...row, ...patch } : row,
      ),
    }))
  const addRow = () =>
    setForm((current) =>
      current.agenda.length >= LAYOUT_LIMITS.agendaItems
        ? current
        : { ...current, agenda: [...current.agenda, newRow()] },
    )
  const removeRow = (key) =>
    setForm((current) => ({
      ...current,
      agenda: current.agenda.filter((row) => row.key !== key),
    }))

  const applySplit = () => {
    const result = splitAnnouncement(paste)
    setUndo(form)
    setForm((current) => ({
      ...current,
      template: 'energy',
      hook: result.layout.hook,
      intro: result.layout.intro,
      agenda: result.layout.agenda.length
        ? result.layout.agenda.map((a) => newRow(a.emoji, a.text))
        : [newRow()],
      closing: result.layout.closing,
      signOff: result.layout.signOff || current.signOff,
      description: result.extras,
      registerUrl: current.registerUrl || result.registerUrl,
    }))
    setPasteReport(result)
    setPaste('')
  }

  const uploadPoster = async (file) => {
    if (!file) return
    setPosterBusy(true)
    setFields((current) => ({ ...current, imageUrl: undefined }))
    try {
      const prepared = await preparePhoto(file, POSTER_MAX_BYTES)
      const result = await apiPostFile(
        `/member/cp/${encodeURIComponent(slug)}/posters`,
        prepared,
      )
      set('imageUrl', result.poster.url)
    } catch (err) {
      setFields((current) => ({
        ...current,
        imageUrl:
          err instanceof PhotoPrepError
            ? err.message
            : err.message || 'The poster could not be uploaded.',
      }))
    } finally {
      setPosterBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    if (busy || posterBusy) return
    setBusy(true)
    setError(null)
    setFields({})
    const body = {
      title: form.title,
      description: form.description,
      date: form.date,
      time: form.time,
      timeZone: form.timeZone,
      registerUrl: form.registerUrl,
      notifyEveryone: form.notifyEveryone,
      durationMinutes: Number(form.durationMinutes),
      imageUrl: form.imageUrl || '',
      layout: layoutOf(form),
      ...(editing ? { version: session.version } : {}),
    }
    try {
      const result = editing
        ? await apiPatch(
            `/member/cp/${encodeURIComponent(slug)}/sessions/${session.id}`,
            body,
          )
        : await apiPost(`/member/cp/${encodeURIComponent(slug)}/sessions`, body)
      onSaved(result)
    } catch (err) {
      setFields(err.fields || {})
      setError(err.message)
      setTab('edit')
    } finally {
      setBusy(false)
    }
  }

  const submitLabel = busy
    ? 'Saving…'
    : editing
      ? live || link.allowlisted
        ? 'Save changes'
        : 'Save and keep for staff check'
      : link.ok && !link.allowlisted
        ? 'Send for staff check'
        : `Publish to ${groupName}`

  const layoutForPreview = layoutOf(form)

  return (
    <SidePanel
      title={editing ? 'Edit session' : 'New session'}
      onClose={onClose}
      className="cpSessionPanel"
    >
      <div className="cpPanelTabs" role="group" aria-label="Form or preview">
        {[
          ['edit', 'Write'],
          ['preview', 'Preview'],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="cpSessionLayout" data-tab={tab}>
        <div className="cpFormPane">
          {error && <ErrorCard message={error} />}
          <form className="stack cpSessionForm" onSubmit={submit} noValidate>
            <label className="field">
              <span>Start from template</span>
              <select
                className="input"
                value={form.template}
                onChange={(e) => set('template', e.target.value)}
              >
                {TEMPLATES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <span className="cpSessionHint">
                {TEMPLATES.find((t) => t.value === form.template)?.hint} Grey
                text in the boxes is only an example.
              </span>
            </label>

            <div className={`field${fields.imageUrl ? ' hasError' : ''}`}>
              <span>Poster (optional)</span>
              {form.imageUrl ? (
                <div className="cpSessionPoster">
                  <img src={form.imageUrl} alt="Poster preview" />
                  <Button
                    sm
                    variant="ghost"
                    onClick={() => set('imageUrl', '')}
                    disabled={posterBusy || busy}
                  >
                    <Trash size={16} aria-hidden /> Remove poster
                  </Button>
                </div>
              ) : (
                <label className="cpSessionUpload">
                  <Photo size={22} aria-hidden />
                  <span>
                    {posterBusy
                      ? 'Uploading…'
                      : 'Add a JPG, PNG or WebP poster (up to 5 MB)'}
                  </span>
                  <input
                    ref={fileRef}
                    type="file"
                    accept={POSTER_TYPES}
                    disabled={posterBusy || busy}
                    onChange={(e) => uploadPoster(e.target.files?.[0])}
                  />
                </label>
              )}
              <FieldError msg={fields.imageUrl} />
            </div>

            <label className={`field${fields.title ? ' hasError' : ''}`}>
              <span>Title</span>
              <input
                className="input"
                value={form.title}
                maxLength={TITLE_MAX}
                required
                placeholder="e.g. ⚡ Back to the Future with COP31: Energy Debrief"
                aria-invalid={!!fields.title}
                onChange={(e) => set('title', e.target.value)}
              />
              <FieldError msg={fields.title} />
            </label>

            {templated && (
              <>
                <details className="cpSplit" open={Boolean(pasteReport)}>
                  <summary>
                    Pasted a whole announcement? Split it into the template
                  </summary>
                  <div className="stack">
                    <textarea
                      className="input textarea"
                      rows={5}
                      aria-label="Pasted announcement"
                      placeholder="Paste the WhatsApp or email text here. The first line becomes the hook, lines starting with an emoji or bullet become agenda items."
                      value={paste}
                      onChange={(e) => setPaste(e.target.value)}
                    />
                    <div className="rowGap">
                      <Button
                        sm
                        variant="secondary"
                        disabled={!paste.trim()}
                        onClick={applySplit}
                      >
                        Split into template
                      </Button>
                      {undo && (
                        <Button
                          sm
                          variant="ghost"
                          onClick={() => {
                            setForm(undo)
                            setUndo(null)
                            setPasteReport(null)
                          }}
                        >
                          Undo
                        </Button>
                      )}
                    </div>
                    {pasteReport && (
                      <p className="cpSplitNote" role="status">
                        Done. This is a best guess, so check every field below
                        before publishing.
                        {pasteReport.notes.length > 0 &&
                          ` Not copied (set these in the form): ${pasteReport.notes.join(' · ')}`}
                      </p>
                    )}
                  </div>
                </details>

                <label className={`field${fields.hook ? ' hasError' : ''}`}>
                  <span>Hook (one catchy line)</span>
                  <input
                    className="input"
                    value={form.hook}
                    maxLength={LAYOUT_LIMITS.hook}
                    placeholder="🎬 Did COP31 take us forward… or send us back in time?"
                    onChange={(e) => set('hook', e.target.value)}
                  />
                  <FieldError msg={fields.hook} />
                </label>

                <label className={`field${fields.intro ? ' hasError' : ''}`}>
                  <span>Short intro</span>
                  <textarea
                    className="input textarea"
                    rows={4}
                    maxLength={LAYOUT_LIMITS.intro}
                    placeholder="Two or three sentences: what the session is, who it is for and why it matters now."
                    value={form.intro}
                    onChange={(e) => set('intro', e.target.value)}
                  />
                  <FieldError msg={fields.intro} />
                </label>

                <fieldset
                  className={`field cpAgenda${fields.agenda ? ' hasError' : ''}`}
                >
                  <legend>What's on the agenda?</legend>
                  {form.agenda.map((row, index) => (
                    <div className="cpAgendaRow" key={row.key}>
                      <input
                        className="input cpAgendaEmoji"
                        aria-label={`Emoji for item ${index + 1}`}
                        value={row.emoji}
                        maxLength={LAYOUT_LIMITS.emoji}
                        placeholder="⚡"
                        onChange={(e) =>
                          setRow(row.key, { emoji: e.target.value })
                        }
                      />
                      <EmojiPicker
                        onPick={(emoji) => setRow(row.key, { emoji })}
                      />
                      <input
                        className="input cpAgendaText"
                        aria-label={`Agenda item ${index + 1}`}
                        value={row.text}
                        maxLength={LAYOUT_LIMITS.agendaText}
                        placeholder={
                          [
                            'Outcomes of the negotiations',
                            'What was adopted and what was missed',
                            'The road ahead for youth advocacy',
                          ][index] || 'Another agenda point'
                        }
                        onChange={(e) =>
                          setRow(row.key, { text: e.target.value })
                        }
                      />
                      <button
                        type="button"
                        className="iconButton"
                        aria-label={`Remove agenda item ${index + 1}`}
                        onClick={() => removeRow(row.key)}
                      >
                        <Remove size={16} aria-hidden />
                      </button>
                    </div>
                  ))}
                  <Button
                    sm
                    variant="ghost"
                    onClick={addRow}
                    disabled={form.agenda.length >= LAYOUT_LIMITS.agendaItems}
                  >
                    <Plus size={16} aria-hidden /> Add agenda item
                  </Button>
                  <FieldError msg={fields.agenda} />
                </fieldset>
              </>
            )}

            <div className="cpSessionWhen">
              <DatePicker
                label="Date"
                value={form.date}
                onChange={(value) => set('date', value)}
                error={fields.date}
              />
              <label className={`field${fields.time ? ' hasError' : ''}`}>
                <span>Start time</span>
                <input
                  className="input"
                  type="time"
                  value={form.time}
                  step={300}
                  aria-invalid={!!fields.time}
                  onChange={(e) => set('time', e.target.value)}
                />
                <FieldError msg={fields.time} />
              </label>
            </div>
            <SearchableSelect
              label="Time zone of that start time"
              options={zones}
              value={form.timeZone}
              onChange={(value) => set('timeZone', value)}
              error={fields.timeZone}
              searchPlaceholder="Search cities or zones…"
            />
            <label className="field">
              <span>Length</span>
              <select
                className="input"
                value={form.durationMinutes}
                onChange={(e) => set('durationMinutes', Number(e.target.value))}
              >
                {SESSION_DURATIONS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {durationLabel(minutes)}
                  </option>
                ))}
              </select>
              <FieldError msg={fields.durationMinutes} />
            </label>
            <div className="cpSessionPreview" aria-live="polite">
              {!preview ? (
                <p className="meta">
                  Pick a date and time to see it in UTC, Bangkok and your time.
                </p>
              ) : preview.error ? (
                <p className="fieldError">{preview.error}</p>
              ) : (
                <dl>
                  {preview.lines.map((line) => (
                    <div key={line.label}>
                      <dt>{line.label}</dt>
                      <dd className="mono">{line.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>

            <label className={`field${fields.registerUrl ? ' hasError' : ''}`}>
              <span>Register or join link</span>
              <input
                className="input"
                type="url"
                inputMode="url"
                value={form.registerUrl}
                placeholder="https://…zoom.us/meeting/register/…"
                aria-invalid={!!fields.registerUrl}
                aria-describedby="cpSessionLinkHint"
                onBlur={() => setLinkTouched(true)}
                onChange={(e) => set('registerUrl', e.target.value)}
              />
              <FieldError
                msg={
                  fields.registerUrl ||
                  (linkTouched && form.registerUrl && !link.ok
                    ? link.reason
                    : '')
                }
              />
              <span id="cpSessionLinkHint" className="cpSessionHint">
                {link.ok && link.allowlisted
                  ? `✓ ${link.host} is on the allowed list, so this publishes straight away.`
                  : link.ok
                    ? live && link.url !== session?.registerUrl
                      ? `Links on ${link.host} need a staff check. Live sessions can only switch to an allowed link.`
                      : `Links on ${link.host} need a staff check first. The session goes live once staff approve it.`
                    : `Allowed straight away: ${ALLOWLIST_LABEL}. The button reads "Register to join".`}
              </span>
            </label>

            {templated && (
              <>
                <label className={`field${fields.closing ? ' hasError' : ''}`}>
                  <span>Closing line</span>
                  <input
                    className="input"
                    value={form.closing}
                    maxLength={LAYOUT_LIMITS.closing}
                    placeholder="See you there!"
                    onChange={(e) => set('closing', e.target.value)}
                  />
                  <FieldError msg={fields.closing} />
                </label>
                <label className={`field${fields.signOff ? ' hasError' : ''}`}>
                  <span>Sign-off</span>
                  <input
                    className="input"
                    value={form.signOff}
                    maxLength={LAYOUT_LIMITS.signOff}
                    onChange={(e) => set('signOff', e.target.value)}
                  />
                  <FieldError msg={fields.signOff} />
                </label>
              </>
            )}

            <label className={`field${fields.description ? ' hasError' : ''}`}>
              <span>
                {templated
                  ? 'Anything else to add (optional)'
                  : 'What it is about (optional)'}
              </span>
              <textarea
                className="input textarea"
                rows={templated ? 3 : 5}
                maxLength={DESCRIPTION_MAX}
                placeholder={
                  templated
                    ? 'Extra details, speakers or logistics. Leave empty if not needed.'
                    : ''
                }
                value={form.description}
                onChange={(e) => set('description', e.target.value)}
              />
              <span className="cpSessionHint mono">
                {form.description.length}/{DESCRIPTION_MAX}
              </span>
              <FieldError msg={fields.description} />
            </label>

            <label className="resourceCheck">
              <input
                type="checkbox"
                checked={form.notifyEveryone}
                disabled={session?.notifyEveryone === 'approved'}
                onChange={(e) => set('notifyEveryone', e.target.checked)}
              />
              <span>
                Ask staff to remind everyone in YOUNGO, not just {groupName}.
                {session?.notifyEveryone === 'approved'
                  ? ' Staff approved this.'
                  : ' Your group is notified either way.'}
              </span>
            </label>

            <Button
              type="submit"
              variant="primary"
              disabled={busy || posterBusy || Boolean(preview?.error)}
            >
              {submitLabel}
            </Button>
            <p className="meta cpSessionFoot">
              {editing
                ? live
                  ? 'Saving updates the calendar and Home notice. If you change the time, the group is told in the Hub and reminders move with it. No new email is sent.'
                  : 'This session is still waiting for a staff check.'
                : `Publishing adds it to the calendar and Home, notifies ${groupName} in the Hub and by push, emails the group (up to ${GROUP_EMAILS_PER_DAY} emails per group per day), and sends reminders the day before, 1 hour before and at the start.`}
            </p>
          </form>
        </div>
        <aside className="cpPreviewPane" aria-label="Preview">
          <SessionPreview
            slug={slug}
            groupName={groupName}
            form={form}
            layout={layoutForPreview}
          />
        </aside>
      </div>
    </SidePanel>
  )
}
