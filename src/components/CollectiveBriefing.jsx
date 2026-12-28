import { useEffect, useState } from 'react'
import { apiGet, apiPost } from '../lib/api.js'
import { friendlyPeriod } from '../lib/briefingPeriod.js'
import { Button } from './ui.jsx'
import { BriefingReview, BriefingView } from './NegotiationBriefing.jsx'

const CLAIM_GROUPS = [
  ['priorities', 'Priorities'],
  ['progress', 'Progress'],
  ['blockers', 'Blockers'],
  ['nextSteps', 'Next steps'],
]

function claimList(data, key) {
  const snake = key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
  const value = data?.[key] ?? data?.[snake]
  return Array.isArray(value) ? value : []
}

function claimCitations(claim) {
  if (Array.isArray(claim?.citations)) return claim.citations
  if (claim?.citation && typeof claim.citation === 'object') {
    return [claim.citation]
  }
  return []
}

function periodLabel(data) {
  const period = data?.reportingPeriod ?? data?.reporting_period
  const friendly = friendlyPeriod(period)
  if (friendly) return friendly
  if (!period) return ''
  if (typeof period === 'string') return period
  if (typeof period.label === 'string') return period.label
  if (period.start && period.end) return `${period.start} – ${period.end}`
  return ''
}

function ClaimList({ claims }) {
  if (!claims.length) {
    return <p className="cb-empty">None in this update.</p>
  }

  return (
    <ul className="cb-claims">
      {claims.map((claim, index) => (
        <li
          className="cb-claim"
          key={claim.id || `${claim.text || 'claim'}-${index}`}
        >
          <p className="cb-claim-text">{claim.text}</p>
          {claim.caveat ? <p className="cb-caveat">{claim.caveat}</p> : null}
          {claimCitations(claim).map((citation, citationIndex) => (
            <div
              className="cb-citation"
              key={`${citation.locator || 'citation'}-${citationIndex}`}
            >
              {citation.locator ? (
                <p className="cb-locator">{citation.locator}</p>
              ) : null}
              {citation.excerpt ? (
                <blockquote className="cb-excerpt">
                  {citation.excerpt}
                </blockquote>
              ) : null}
            </div>
          ))}
        </li>
      ))}
    </ul>
  )
}

const CLAIM_FIELDS = [
  ['progress', 'Progress'],
  ['priorities', 'Priorities'],
  ['blockers', 'Blockers'],
  ['next_steps', 'Next steps'],
]

function ProposalForm({ slug, baseVersionId, onDone }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [locator, setLocator] = useState('')
  const [excerpt, setExcerpt] = useState('')
  const [field, setField] = useState('progress')
  const [text, setText] = useState('')
  const [caveat, setCaveat] = useState('Reported in the submitted note.')
  const [period, setPeriod] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    const cleanExcerpt = excerpt.trim()
    if (!body.includes(cleanExcerpt) || !cleanExcerpt) {
      setError('The excerpt has to appear in the note.')
      return
    }
    setBusy(true)
    setError(null)
    setDone(false)
    try {
      const source = await apiPost(
        `/member/collective/${encodeURIComponent(slug)}/sources`,
        { title, audience: 'public' },
      )
      const version = await apiPost(
        `/member/collective/${encodeURIComponent(slug)}/sources/${source.sourceId}/versions`,
        {
          title,
          body,
          passages: [{ locator, excerpt: cleanExcerpt }],
        },
      )
      await apiPost(
        `/member/collective/${encodeURIComponent(slug)}/candidates`,
        {
          baseVersionId: baseVersionId || null,
          reportingPeriod: period,
          claims: [
            {
              field,
              text,
              passageId: version.passages[0].id,
              caveat,
            },
          ],
          idempotencyKey: crypto.randomUUID(),
        },
      )
      setDone(true)
      setBody('')
      setExcerpt('')
      setText('')
      onDone()
    } catch (submitError) {
      setError(submitError?.message || 'The proposal could not be filed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="cb-form" onSubmit={submit}>
      <h3 className="cb-group-title">File a cited note</h3>
      <label className="cb-field">
        Title
        <input
          className="cb-input"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={200}
        />
      </label>
      <label className="cb-field">
        Note
        <textarea
          className="cb-input"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          required
          rows={4}
        />
      </label>
      <label className="cb-field">
        Locator
        <input
          className="cb-input"
          value={locator}
          onChange={(event) => setLocator(event.target.value)}
          required
          maxLength={200}
        />
      </label>
      <label className="cb-field">
        Excerpt from the note
        <textarea
          className="cb-input"
          value={excerpt}
          onChange={(event) => setExcerpt(event.target.value)}
          required
          rows={2}
        />
      </label>
      <label className="cb-field">
        Reporting period
        <input
          className="cb-input"
          value={period}
          onChange={(event) => setPeriod(event.target.value)}
          required
          maxLength={200}
        />
      </label>
      <label className="cb-field">
        Claim field
        <select
          className="cb-input"
          value={field}
          onChange={(event) => setField(event.target.value)}
        >
          {CLAIM_FIELDS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="cb-field">
        Claim
        <textarea
          className="cb-input"
          value={text}
          onChange={(event) => setText(event.target.value)}
          required
          rows={2}
        />
      </label>
      <label className="cb-field">
        Caveat
        <input
          className="cb-input"
          value={caveat}
          onChange={(event) => setCaveat(event.target.value)}
          required
          maxLength={2000}
        />
      </label>
      {error ? (
        <p className="cb-error" role="alert">
          {error}
        </p>
      ) : null}
      {done ? (
        <p className="cb-status" role="status">
          Proposal filed. Another person accepts it before it enters the
          briefing.
        </p>
      ) : null}
      <Button type="submit" variant="primary" disabled={busy}>
        {busy ? 'Filing…' : 'File proposal'}
      </Button>
    </form>
  )
}

function CandidateQueue({ slug, refreshKey, onDone }) {
  const [rows, setRows] = useState([])
  const [error, setError] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [focusId] = useState(() => {
    if (typeof window === 'undefined') return null
    return new URLSearchParams(window.location.search).get('review')
  })

  const load = () => {
    apiGet(`/member/collective/${encodeURIComponent(slug)}/candidates`)
      .then((data) => {
        setRows(Array.isArray(data?.candidates) ? data.candidates : [])
        setError(null)
      })
      .catch((loadError) => {
        setError(loadError?.message || 'Proposals could not be loaded.')
      })
  }

  useEffect(() => {
    load()
  }, [slug, refreshKey])

  const act = async (id, path, body) => {
    setBusyId(id)
    setError(null)
    try {
      await apiPost(
        `/member/collective/candidates/${encodeURIComponent(id)}/${path}`,
        body,
      )
      load()
      onDone()
    } catch (actionError) {
      setError(actionError?.message || 'That action could not be completed.')
    } finally {
      setBusyId(null)
    }
  }

  useEffect(() => {
    if (!focusId || !rows.some((row) => row.id === focusId)) return
    const target = document.getElementById(`briefing-review-${focusId}`)
    if (!target) return
    target.scrollIntoView({ block: 'start' })
    target.focus({ preventScroll: true })
  }, [focusId, rows])

  if (!rows.length && !error) return null

  return (
    <div className="cb-queue">
      <h3 className="cb-group-title">Proposals waiting</h3>
      {error ? (
        <p className="cb-error" role="alert">
          {error}
        </p>
      ) : null}
      <ul className="cb-claims">
        {rows.map((row) => (
          <li
            className={`cb-claim${focusId === row.id ? ' cb-claim-focus' : ''}`}
            id={`briefing-review-${row.id}`}
            tabIndex={-1}
            key={row.id}
          >
            {row.structured && row.briefing ? (
              <>
                <p className="cb-meta">
                  {row.state} · {friendlyPeriod(row.reportingPeriod)}
                  {row.submittedByAgent
                    ? ` · submitted by agent ${row.submittedByAgent}`
                    : ''}
                </p>
                <BriefingReview candidate={row} onChanged={onDone} />
              </>
            ) : (
              <>
                <p className="cb-meta">
                  {row.state} · {friendlyPeriod(row.reportingPeriod)}
                </p>
                {row.proposedBy === 'service' ? (
                  <p className="cb-note">
                    Proposed automatically by the Negotiations digest. Check
                    each item against its source before accepting. Applying
                    replaces the current briefing.
                  </p>
                ) : null}
                {row.claims?.map((claim, index) => (
                  <div key={`${row.id}-${index}`}>
                    <p className="cb-claim-text">{claim.text}</p>
                    {claim.caveat ? (
                      <p className="cb-note">{claim.caveat}</p>
                    ) : null}
                  </div>
                ))}
                <div className="cb-actions">
                  {row.canReview ? (
                    <>
                      <Button
                        variant="primary"
                        sm
                        disabled={busyId === row.id}
                        onClick={() =>
                          act(row.id, 'review', { decision: 'accept' })
                        }
                      >
                        Accept
                      </Button>
                      <Button
                        sm
                        disabled={busyId === row.id}
                        onClick={() =>
                          act(row.id, 'review', { decision: 'reject' })
                        }
                      >
                        Reject
                      </Button>
                    </>
                  ) : null}
                  {row.canApply ? (
                    <Button
                      variant="primary"
                      sm
                      disabled={busyId === row.id}
                      onClick={() => act(row.id, 'apply', {})}
                    >
                      Apply to briefing
                    </Button>
                  ) : null}
                  {row.ownProposal && row.state === 'proposed' ? (
                    <p className="cb-note">
                      Waiting for another person to review.
                    </p>
                  ) : null}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function CollectiveBriefing({ slug }) {
  const [state, setState] = useState({
    data: null,
    loading: true,
    error: null,
  })
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let alive = true
    setState((current) => {
      const sameGroup = current.data?.wgSlug === slug
      return {
        data: sameGroup ? current.data : null,
        loading: !sameGroup,
        error: null,
      }
    })
    apiGet(`/member/collective/${encodeURIComponent(slug)}/briefing`)
      .then((data) => {
        if (!alive) return
        setState({
          data: data && typeof data === 'object' ? data : null,
          loading: false,
          error: null,
        })
      })
      .catch((error) => {
        if (!alive) return
        setState({
          data: null,
          loading: false,
          error: error?.message || 'The briefing could not be loaded.',
        })
      })
    return () => {
      alive = false
    }
  }, [slug, reloadKey])

  const reload = () => setReloadKey((value) => value + 1)

  const data = state.data
  const accepted = data != null && data.version != null
  const period = accepted ? periodLabel(data) : ''
  const canPropose = Boolean(data?.canPropose ?? data?.can_propose)
  const canReview = Boolean(data?.canReview ?? data?.can_review)

  return (
    <section
      className="cb-panel"
      id="wg-briefing"
      aria-labelledby="cb-briefing-title"
    >
      <h2 id="cb-briefing-title" className="cb-title">
        Working group briefing
      </h2>

      {state.loading ? (
        <p className="cb-status" role="status">
          Loading briefing.
        </p>
      ) : null}

      {state.error ? (
        <p className="cb-error" role="alert">
          {state.error}
        </p>
      ) : null}

      {!state.loading && !state.error && data?.version == null ? (
        <p className="cb-limitation">{data?.limitation}</p>
      ) : null}

      {accepted ? (
        <div className="cb-accepted">
          <p className="cb-kicker">Accepted update</p>
          <p className="cb-meta">
            {period ? <span>{period}</span> : null}
            <span>Version {data.version}</span>
          </p>
        </div>
      ) : null}

      {accepted && data.briefing ? (
        <BriefingView briefing={data.briefing} />
      ) : null}

      {accepted && !data.briefing
        ? CLAIM_GROUPS.map(([key, label]) => (
            <div className="cb-group" key={key}>
              <h3 className="cb-group-title">{label}</h3>
              <ClaimList claims={claimList(data, key)} />
            </div>
          ))
        : null}

      {!state.loading && !state.error && (canPropose || canReview) ? (
        <CandidateQueue slug={slug} refreshKey={reloadKey} onDone={reload} />
      ) : null}
      {!state.loading && !state.error && canPropose ? (
        <ProposalForm
          slug={slug}
          baseVersionId={data?.id || null}
          onDone={reload}
        />
      ) : null}
    </section>
  )
}
