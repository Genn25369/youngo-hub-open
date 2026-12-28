import { Button } from './ui.jsx'
import { FieldError } from './FormControls.jsx'

export function PublicPageEditor({ payload, set, fields, busy }) {
  const changeSection = (index, key, value) =>
    set(
      'sections',
      payload.sections.map((section, position) =>
        position === index ? { ...section, [key]: value } : section,
      ),
    )
  return (
    <>
      <label className="field">
        Introduction
        <textarea
          aria-label="Introduction"
          className="input textarea"
          required
          maxLength={1000}
          value={payload.intro}
          onChange={(event) => set('intro', event.target.value)}
        />
      </label>
      <FieldError msg={fields.intro} />
      <FieldError msg={fields.sections} />
      {payload.sections.map((section, index) => (
        <fieldset key={index} className="card stackSm" disabled={busy}>
          <legend>Section {index + 1}</legend>
          <label className="field">
            Section anchor
            <input
              className="input"
              required
              value={section.id}
              onChange={(event) =>
                changeSection(index, 'id', event.target.value)
              }
            />
          </label>
          <label className="field">
            Section heading
            <input
              className="input"
              required
              maxLength={160}
              value={section.title}
              onChange={(event) =>
                changeSection(index, 'title', event.target.value)
              }
            />
          </label>
          <label className="field">
            Section text
            <textarea
              aria-label={`Section ${index + 1} text`}
              className="input textarea"
              required
              rows={4}
              maxLength={4000}
              value={section.body}
              onChange={(event) =>
                changeSection(index, 'body', event.target.value)
              }
            />
          </label>
          <label className="field">
            Link label
            <input
              className="input"
              value={section.linkLabel || ''}
              onChange={(event) =>
                changeSection(index, 'linkLabel', event.target.value || null)
              }
            />
          </label>
          <label className="field">
            Link destination
            <input
              className="input"
              value={section.linkUrl || ''}
              onChange={(event) =>
                changeSection(index, 'linkUrl', event.target.value || null)
              }
            />
          </label>
          <Button
            disabled={payload.sections.length <= 1}
            onClick={() =>
              set(
                'sections',
                payload.sections.filter((_, position) => position !== index),
              )
            }
          >
            Remove section {index + 1}
          </Button>
        </fieldset>
      ))}
      <Button
        disabled={busy || payload.sections.length >= 30}
        onClick={() =>
          set('sections', [
            ...payload.sections,
            { id: `section-${Date.now()}`, title: '', body: '' },
          ])
        }
      >
        Add section
      </Button>
      <label className="field">
        Source credits (one per line)
        <textarea
          aria-label="Source credits (one per line)"
          className="input textarea"
          required
          value={payload.sourceCredits.join('\n')}
          onChange={(event) =>
            set('sourceCredits', event.target.value.split('\n'))
          }
        />
      </label>
      <FieldError msg={fields.sourceCredits} />
      <FieldError msg={fields.baseRevisionId || fields.payload} />
    </>
  )
}

export function PublicPagePreview({ payload }) {
  return (
    <details>
      <summary>Review full page content</summary>
      <h3>{payload.title}</h3>
      <p>{payload.intro}</p>
      {payload.sections.map((section) => (
        <section key={section.id}>
          <h4>{section.title}</h4>
          <p style={{ whiteSpace: 'pre-wrap' }}>{section.body}</p>
          {section.linkUrl && (
            <p>
              {section.linkLabel}: {section.linkUrl}
            </p>
          )}
        </section>
      ))}
      <p>Source credits: {payload.sourceCredits.join('; ')}</p>
    </details>
  )
}
