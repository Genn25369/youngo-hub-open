import { useEffect, useState } from 'react'
import { apiPost } from '../../lib/api.js'
import { SessionText } from '../../components/SessionText.jsx'
import { viewerZone } from './sessionTime.js'

/**
 * Live preview of what a session will look like: the event page and the group
 * email, rendered by the server from the same fields as the published copy.
 */
export function SessionPreview({ slug, groupName, form, layout }) {
  const [view, setView] = useState('event')
  const [device, setDevice] = useState('mobile')
  const [result, setResult] = useState(null)
  const [failed, setFailed] = useState(false)

  const key = JSON.stringify({
    t: form.title,
    d: form.description,
    date: form.date,
    time: form.time,
    zone: form.timeZone,
    len: form.durationMinutes,
    url: form.registerUrl,
    img: form.imageUrl,
    layout,
  })

  useEffect(() => {
    let live = true
    const timer = setTimeout(() => {
      apiPost(`/member/cp/${encodeURIComponent(slug)}/sessions/preview`, {
        title: form.title,
        description: form.description,
        date: form.date,
        time: form.time,
        timeZone: form.timeZone,
        durationMinutes: Number(form.durationMinutes),
        registerUrl: form.registerUrl,
        imageUrl: form.imageUrl,
        layout,
        viewerZone: viewerZone(),
      })
        .then((data) => {
          if (!live) return
          setFailed(false)
          setResult(data)
        })
        .catch(() => live && setFailed(true))
    }, 450)
    return () => {
      live = false
      clearTimeout(timer)
    }
    // key captures every input the preview depends on.
  }, [key, slug])

  const title = form.title.trim() || 'Your session title'
  return (
    <div className="cpPreview" aria-label="Preview">
      <div className="cpPreviewBar">
        <div className="cpSeg" role="group" aria-label="Preview of">
          {[
            ['event', 'Event page'],
            ['email', 'Email'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => setView(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="cpSeg" role="group" aria-label="Screen size">
          {[
            ['mobile', 'Mobile'],
            ['desktop', 'Desktop'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={device === value}
              onClick={() => setDevice(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {failed && (
        <p className="meta">The preview could not refresh. It will retry.</p>
      )}
      <div className={`cpPreviewFrame cpPreviewFrame--${device}`}>
        {view === 'event' ? (
          <div className="cpPreviewPage">
            <h2 className="cpPreviewTitle">{title}</h2>
            {form.imageUrl && (
              <img className="cpPreviewPoster" src={form.imageUrl} alt="" />
            )}
            <div className="card cpPreviewFacts">
              <p className="mono">{result?.when || '…'}</p>
              <p className="meta">Hosted by {groupName}</p>
              <span className="btn btn-primary btn-sm">Register to join</span>
            </div>
            <section className="card eventDescription">
              {result?.eventText ? (
                <SessionText
                  text={result.eventText}
                  paraClassName="eventDescriptionPara"
                />
              ) : (
                <p className="meta">
                  Fill in the template and it appears here as you type.
                </p>
              )}
            </section>
          </div>
        ) : result?.email ? (
          <iframe
            className="cpPreviewEmail"
            title="Group email preview"
            sandbox=""
            srcDoc={result.email.html}
          />
        ) : (
          <p className="meta">Loading the email preview…</p>
        )}
      </div>
      {result?.sampleDate && (
        <p className="meta">
          The date shown is a sample until you pick a date and time.
        </p>
      )}
    </div>
  )
}
