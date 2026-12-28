import { useState } from 'react'
import { TbGavel as Gavel } from 'react-icons/tb'
import { roleKindLabel } from '../../shared/representation.js'
import {
  RoleBodyField,
  RoleKindField,
  bodyPayload,
} from '../components/RoleBodyFields.jsx'
import { A, Async, Button, PageHeader, Section } from '../components/ui.jsx'
import { apiPost, apiPut, useApi } from '../lib/api.js'

function OpenRound({ onDone }) {
  const [kind, setKind] = useState('')
  const [bodySlug, setBodySlug] = useState('')
  const [bodyLabel, setBodyLabel] = useState('')
  const [roleTitle, setRoleTitle] = useState('')
  const [eligibility, setEligibility] = useState('')
  const [applyUrl, setApplyUrl] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    setBusy(true)
    setError('')
    try {
      await apiPost('/member/selections', {
        roleKind: kind,
        roleTitle,
        eligibility,
        applyUrl,
        ...bodyPayload(kind, bodySlug, bodyLabel),
      })
      setRoleTitle('')
      setEligibility('')
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card cardTight stack">
      <RoleKindField kind={kind} onChange={setKind} />
      <RoleBodyField
        kind={kind}
        bodySlug={bodySlug}
        bodyLabel={bodyLabel}
        onSlug={setBodySlug}
        onLabel={setBodyLabel}
      />
      <label className="field">
        <span>Role title</span>
        <input
          className="input"
          value={roleTitle}
          onChange={(event) => setRoleTitle(event.target.value)}
        />
      </label>
      <label className="field">
        <span>Who can apply</span>
        <textarea
          className="input textarea"
          rows="3"
          value={eligibility}
          onChange={(event) => setEligibility(event.target.value)}
        />
      </label>
      <label className="field">
        <span>External application link</span>
        <input
          className="input"
          value={applyUrl}
          onChange={(event) => setApplyUrl(event.target.value)}
          placeholder="Optional https://"
        />
      </label>
      {error && <p className="meta">{error}</p>}
      <Button variant="primary" disabled={busy} onClick={submit}>
        Publish this round
      </Button>
    </div>
  )
}

function DecideForm({ round, onDone }) {
  const [declaredCount, setDeclaredCount] = useState(
    String(round.applicants?.length || 0),
  )
  const [emails, setEmails] = useState('')
  const [rationale, setRationale] = useState('')
  const [report, setReport] = useState('')
  const [conflictNote, setConflictNote] = useState('')
  const [error, setError] = useState('')

  async function submit() {
    setError('')
    try {
      await apiPost(`/member/selections/${round.id}/decide`, {
        declaredCount: Number(declaredCount),
        appointedEmails: emails.split(/[\s,;]+/).filter(Boolean),
        rationale,
        report,
        conflictNote,
      })
      onDone()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="stack">
      <p className="meta">
        Applicants on the Hub:{' '}
        {(round.applicants || [])
          .map((person) => person.displayName)
          .join(', ') || 'none yet'}
      </p>
      <label className="field">
        <span>Applicant count</span>
        <input
          className="input"
          inputMode="numeric"
          value={declaredCount}
          onChange={(event) => setDeclaredCount(event.target.value)}
        />
      </label>
      <label className="field">
        <span>Emails of appointed Hub accounts</span>
        <textarea
          className="input textarea"
          rows="2"
          value={emails}
          onChange={(event) => setEmails(event.target.value)}
        />
      </label>
      <label className="field">
        <span>Rationale</span>
        <textarea
          className="input textarea"
          rows="3"
          value={rationale}
          onChange={(event) => setRationale(event.target.value)}
        />
      </label>
      <label className="field">
        <span>Report</span>
        <textarea
          className="input textarea"
          rows="5"
          value={report}
          onChange={(event) => setReport(event.target.value)}
        />
      </label>
      <label className="field">
        <span>Conflict note</span>
        <input
          className="input"
          value={conflictNote}
          onChange={(event) => setConflictNote(event.target.value)}
        />
      </label>
      {error && <p className="meta">{error}</p>}
      <Button variant="primary" onClick={submit}>
        Publish the outcome
      </Button>
    </div>
  )
}

export function SelectionDesk() {
  const query = useApi('/member/selections')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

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
        icon={Gavel}
        title="Selections"
        description="GCT members publish selection rounds, record outcomes, and write the report readers see on the Representation portal."
      />
      <p className="meta">
        The public record is on the{' '}
        <A href="/about/representation" className="inlineLink">
          Representation portal
        </A>
        .
      </p>
      {error && <p className="meta">{error}</p>}
      <Async query={query}>
        {(data) => (
          <>
            {data.access?.canAdminister && (
              <>
                <details className="deskDisclosure">
                  <summary>Open a round</summary>
                  <OpenRound onDone={query.retry} />
                </details>
                <details className="deskDisclosure">
                  <summary>Standing note</summary>
                  <label className="field">
                    <span>Note on the public portal</span>
                    <textarea
                      className="input textarea"
                      rows="3"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                    />
                  </label>
                  <Button
                    onClick={async () => {
                      setError('')
                      try {
                        await apiPut('/member/representation/note', {
                          body: note,
                        })
                        query.retry()
                      } catch (err) {
                        setError(err.message)
                      }
                    }}
                  >
                    Save note
                  </Button>
                </details>
              </>
            )}
            <Section label="Rounds">
              {data.rounds?.length ? (
                [...data.rounds]
                  .sort(
                    (a, b) =>
                      Number(b.status === 'open') - Number(a.status === 'open'),
                  )
                  .map((round) => (
                    <article key={round.id} className="card cardTight stack">
                      <strong>{round.roleTitle}</strong>
                      <p className="meta">
                        {roleKindLabel(round.roleKind)} · {round.bodyLabel} ·{' '}
                        {round.status}
                        {round.published ? '' : ' · draft'}
                      </p>
                      <p>{round.eligibility}</p>
                      {round.myApplication && (
                        <p className="meta">
                          Your application: {round.myApplication}
                        </p>
                      )}
                      {round.status === 'open' && !round.myApplication && (
                        <Button
                          sm
                          variant="primary"
                          onClick={() =>
                            act(`/member/selections/${round.id}/apply`)
                          }
                        >
                          Apply
                        </Button>
                      )}
                      {data.access?.canAdminister &&
                        round.status === 'announced' && (
                          <Button
                            sm
                            onClick={() =>
                              act(`/member/selections/${round.id}/status`, {
                                status: 'open',
                              })
                            }
                          >
                            Open applications
                          </Button>
                        )}
                      {data.access?.canAdminister &&
                        round.status === 'open' && (
                          <Button
                            sm
                            onClick={() =>
                              act(`/member/selections/${round.id}/status`, {
                                status: 'closed',
                              })
                            }
                          >
                            Close applications
                          </Button>
                        )}
                      {data.access?.canAdminister &&
                        round.status === 'closed' && (
                          <DecideForm round={round} onDone={query.retry} />
                        )}
                      {round.report && (
                        <div>
                          <h3>Report</h3>
                          <p style={{ whiteSpace: 'pre-wrap' }}>
                            {round.report}
                          </p>
                        </div>
                      )}
                    </article>
                  ))
              ) : (
                <p className="meta">No selection rounds yet.</p>
              )}
            </Section>
          </>
        )}
      </Async>
    </div>
  )
}
