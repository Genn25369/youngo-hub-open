import { useState } from 'react'
import {
  SUBMISSION_MISSION_TITLE,
  targetKey,
} from '../../shared/stocktake2026.js'
import { apiPut, useApi } from '../lib/api.js'
import { A, Async, Button } from './ui.jsx'

const PATH = '/member/stocktake-2026/submissions'

function groupLabel(target) {
  return [target.label, target.trackLabel].filter(Boolean).join(' · ')
}

function LinksForm({ target, report, onSaved, onReload }) {
  const [links, setLinks] = useState(report?.links.join('\n') || '')
  const [noSubmissions, setNoSubmissions] = useState(report?.links.length === 0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await apiPut(PATH, {
        target: targetKey(target),
        links: noSubmissions ? '' : links,
        noSubmissions,
        version: report?.version || 0,
      })
      onSaved(result.report)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card cardTight stack" onSubmit={save}>
      <h3>{groupLabel(target)}</h3>
      <label className="field">
        <span>Final submission links, one URL per line</span>
        <textarea
          className="input textarea"
          rows={4}
          value={links}
          disabled={busy || noSubmissions}
          onChange={(event) => setLinks(event.target.value)}
          placeholder="https://"
        />
      </label>
      <label className="authCheck">
        <input
          type="checkbox"
          checked={noSubmissions}
          disabled={busy}
          onChange={(event) => setNoSubmissions(event.target.checked)}
        />
        Our group had no submissions in 2026
      </label>
      {error && <p role="alert">{error.message}</p>}
      {error?.status === 409 && (
        <Button onClick={onReload}>Reload saved report</Button>
      )}
      <Button
        type="submit"
        variant="primary"
        disabled={busy || error?.status === 409}
      >
        {busy ? 'Saving…' : 'Save submission report'}
      </Button>
      <p className="meta" role="status">
        {report
          ? report.links.length
            ? `Saved links: ${report.links.length}`
            : 'Saved: no submissions reported.'
          : 'Awaiting report'}
      </p>
    </form>
  )
}

export function SubmissionLinksMission() {
  const query = useApi(PATH)
  const [saved, setSaved] = useState({})

  function saveReport(report) {
    setSaved((current) => ({ ...current, [report.target]: report }))
  }

  return (
    <section className="stack" aria-labelledby="submission-links-mission">
      <h2 id="submission-links-mission">{SUBMISSION_MISSION_TITLE}</h2>
      <Async
        query={{ ...query, loading: query.loading && !query.data }}
        skeletons={1}
      >
        {({ targets, reports, reviewTargets }) => {
          const byTarget = new Map(
            reports.map((report) => [report.target, report]),
          )
          for (const report of Object.values(saved)) {
            if (report.version > (byTarget.get(report.target)?.version || 0)) {
              byTarget.set(report.target, report)
            }
          }
          return (
            <>
              {targets.length > 0 && (
                <>
                  <p>
                    Coordinate with your co-Contact Points and file one report
                    for each group you cover. Include submissions sent between 1
                    January and 31 December 2026, including joint submissions
                    your group helped prepare. Start with the{' '}
                    <A href="/submissions">Hub submissions page</A> or your
                    group’s records. Use links to the official listing or the
                    final public document. Check that each link opens while
                    signed out.
                  </p>
                  {targets.map((target) => {
                    const key = targetKey(target)
                    const report = byTarget.get(key)
                    return (
                      <LinksForm
                        key={`${key}/${report?.version || 0}`}
                        target={target}
                        report={report}
                        onSaved={saveReport}
                        onReload={query.retry}
                      />
                    )
                  })}
                </>
              )}
              {reviewTargets.length > 0 && (
                <div className="card cardTight stack">
                  <h3>Working group reports</h3>
                  <p className="meta">
                    {
                      reviewTargets.filter((target) =>
                        byTarget.has(targetKey(target)),
                      ).length
                    }{' '}
                    of {reviewTargets.length} reported
                  </p>
                  {[...reviewTargets]
                    .sort((a, b) => groupLabel(a).localeCompare(groupLabel(b)))
                    .map((target) => {
                      const key = targetKey(target)
                      const report = byTarget.get(key)
                      const status = report?.links.length
                        ? `${report.links.length} saved`
                        : report
                          ? 'No submissions reported'
                          : 'Awaiting report'
                      return (
                        <details key={key}>
                          <summary>
                            {groupLabel(target)} · {status}
                          </summary>
                          {report?.links.length > 0 && (
                            <ul>
                              {report.links.map((link) => (
                                <li key={link}>
                                  <a
                                    href={link}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{ overflowWrap: 'anywhere' }}
                                  >
                                    {link}
                                  </a>
                                </li>
                              ))}
                            </ul>
                          )}
                        </details>
                      )
                    })}
                </div>
              )}
            </>
          )
        }}
      </Async>
    </section>
  )
}
