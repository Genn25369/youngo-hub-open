import { useEffect, useState } from 'react'
import { useConsultationDraft } from './Drafts.jsx'
import { A, Button } from '../../components/ui.jsx'
import { apiDelete, apiGet, apiPost, apiPut } from '../../lib/api.js'
import {
  GOAL_AREAS,
  YOUNGO_2027_PATH,
  attributionLine,
} from '../../../shared/youngo2027.js'

function Byline({ by, demo, extra }) {
  return (
    <p className="meta">
      {attributionLine(by)}
      {extra}
      {demo ? ' · Demo' : ''}
    </p>
  )
}

async function flag(type, id) {
  const reason = window.prompt(
    'Why should a moderator look at this? Safeguarding concerns go to the safeguarding focal point, not here.',
  )
  if (reason === null) return null
  return apiPost('/member/youngo-2027/flags', {
    targetType: type,
    targetId: id,
    reason,
  })
}

const EMPTY_PROPOSAL = { title: '', body: '', ask: '', goalArea: '' }

function NewProposal({ cycleId, onCreated }) {
  const {
    value: form,
    dirty,
    edit: setForm,
    clear,
  } = useConsultationDraft(cycleId, 'proposal', EMPTY_PROPOSAL)
  const [initiallyOpen] = useState(dirty)
  const [fields, setFields] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key) => (event) => {
    const { value } = event.target
    setForm((previous) => ({ ...previous, [key]: value }))
  }
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setMessage('')
    setFields({})
    try {
      const { proposal } = await apiPost('/member/youngo-2027/proposals', form)
      clear()
      setMessage(
        proposal.status === 'pending'
          ? 'Posted. It will appear after a moderator reviews it.'
          : 'Posted.',
      )
      onCreated()
    } catch (error) {
      setFields(error.fields || {})
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="card cardTight stack" open={initiallyOpen}>
      <summary className="y27Disclosure">
        <strong>Post a proposal</strong>
      </summary>
      <form onSubmit={submit} noValidate>
        <fieldset className="stack y27FormFields" disabled={busy}>
          <label className="field">
            <span>Title</span>
            <input
              className="input"
              value={form.title}
              required
              aria-invalid={Boolean(fields.title)}
              aria-describedby={
                fields.title ? 'y27-proposal-title-error' : undefined
              }
              onChange={set('title')}
            />
            {fields.title && (
              <p id="y27-proposal-title-error" className="y27Error">
                {fields.title}
              </p>
            )}
          </label>
          <label className="field">
            <span>Goal area</span>
            <select
              className="input"
              required
              aria-invalid={Boolean(fields.goalArea)}
              aria-describedby={
                fields.goalArea ? 'y27-proposal-goalArea-error' : undefined
              }
              value={form.goalArea}
              onChange={set('goalArea')}
            >
              <option value="">Choose</option>
              {GOAL_AREAS.map((area) => (
                <option key={area.key} value={area.key}>
                  {area.title}
                </option>
              ))}
            </select>
            {fields.goalArea && (
              <p id="y27-proposal-goalArea-error" className="y27Error">
                {fields.goalArea}
              </p>
            )}
          </label>
          <label className="field">
            <span>What should YOUNGO do, and why?</span>
            <textarea
              className="input textarea"
              rows="4"
              required
              aria-invalid={Boolean(fields.body)}
              aria-describedby={
                fields.body ? 'y27-proposal-body-error' : undefined
              }
              value={form.body}
              onChange={set('body')}
            />
            {fields.body && (
              <p id="y27-proposal-body-error" className="y27Error">
                {fields.body}
              </p>
            )}
          </label>
          <label className="field">
            <span>What do you need from YOUNGO? (optional)</span>
            <textarea
              className="input textarea"
              rows="2"
              value={form.ask}
              onChange={set('ask')}
            />
          </label>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? 'Posting…' : 'Post proposal'}
          </Button>
        </fieldset>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
  )
}

function ProposalCard({ proposal, writable, canPost, onChange, onVote }) {
  const [comment, setComment] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const { upvotes, voted } = proposal
  async function vote() {
    if (busy) return
    setBusy(true)
    setNote('')
    try {
      const path = `/member/youngo-2027/proposals/${proposal.id}/vote`
      const result = voted ? await apiDelete(path) : await apiPut(path, {})
      onVote(proposal.id, result)
    } catch (error) {
      setNote(error.message)
    } finally {
      setBusy(false)
    }
  }
  async function addComment() {
    if (busy) return
    setBusy(true)
    setNote('')
    try {
      const { comment: saved } = await apiPost(
        `/member/youngo-2027/proposals/${proposal.id}/comments`,
        { body: comment },
      )
      setComment('')
      setNote(
        saved.status === 'pending'
          ? 'Your comment will appear after review.'
          : 'Comment posted.',
      )
      onChange()
    } catch (error) {
      setNote(error.message)
    } finally {
      setBusy(false)
    }
  }
  async function report(type, id) {
    if (busy) return
    setBusy(true)
    try {
      const result = await flag(type, id)
      if (result)
        setNote(
          result.hidden
            ? 'Thanks. It is hidden until a moderator reviews it.'
            : 'Thanks. A moderator will take a look.',
        )
      if (result?.hidden) onChange()
    } catch (error) {
      setNote(error.message)
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    if (busy || !window.confirm('Delete your proposal?')) return
    setBusy(true)
    setNote('')
    try {
      await apiDelete(`/member/youngo-2027/proposals/${proposal.id}`)
      onChange()
    } catch (error) {
      setNote(error.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <article className="card cardTight stack">
      <div className="y27Row">
        <span className="chip chip-neutral">{proposal.goalAreaTitle}</span>
        {proposal.source === 'call' && (
          <span className="chip chip-info">
            From Call {proposal.callSequence || ''}
          </span>
        )}
        {proposal.status !== 'published' && (
          <span className="chip chip-warn">
            {proposal.status === 'pending' ? 'Waiting for review' : 'Hidden'}
          </span>
        )}
      </div>
      <h3>{proposal.title}</h3>
      <Byline by={proposal.by} demo={proposal.demo} />
      <p>{proposal.body}</p>
      {proposal.ask && (
        <p>
          <strong>Ask:</strong> {proposal.ask}
        </p>
      )}
      <div className="y27Row">
        <Button
          sm
          variant={voted ? 'primary' : 'secondary'}
          disabled={busy || !writable || proposal.status !== 'published'}
          onClick={vote}
          aria-pressed={voted}
        >
          ▲ {upvotes} {voted ? 'Upvoted' : 'Upvote'}
        </Button>
        <span className="meta">
          {proposal.commentCount}{' '}
          {proposal.commentCount === 1 ? 'comment' : 'comments'}
        </span>
        {!proposal.own && (
          <Button
            sm
            disabled={busy}
            aria-label={'Flag proposal ' + proposal.title}
            onClick={() => report('proposal', proposal.id)}
          >
            Flag
          </Button>
        )}
        {proposal.own && proposal.source === 'platform' && writable && (
          <Button
            sm
            disabled={busy}
            aria-label={'Delete proposal ' + proposal.title}
            onClick={remove}
          >
            Delete
          </Button>
        )}
      </div>
      {proposal.comments.map((c) => (
        <div key={c.id} className="y27Comment stack">
          <Byline
            by={c.by}
            demo={c.demo}
            extra={c.status === 'pending' ? ' · Waiting for review' : ''}
          />
          <p>{c.body}</p>
          {!c.own && (
            <div className="y27Row">
              <Button
                sm
                disabled={busy}
                onClick={() => report('comment', c.id)}
              >
                Flag
              </Button>
            </div>
          )}
        </div>
      ))}
      {canPost && proposal.status === 'published' && (
        <div className="y27Row">
          <input
            className="input"
            placeholder="Comment to improve this proposal"
            aria-label={'Comment on ' + proposal.title}
            value={comment}
            disabled={busy}
            onChange={(e) => setComment(e.target.value)}
          />
          <Button
            sm
            onClick={addComment}
            disabled={busy || comment.trim().length < 2}
          >
            Comment
          </Button>
        </div>
      )}
      {note && (
        <p role="status" className="meta">
          {note}
        </p>
      )}
    </article>
  )
}

export function ProposalsBoard({ data, active }) {
  const writable = data.access.canWrite
  const canPost = writable && Boolean(data.participant)
  const [sort, setSort] = useState('top')
  const [area, setArea] = useState('')
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState(null)
  const query =
    '/member/youngo-2027/proposals?' + new URLSearchParams({ sort, area })
  const board = result?.query === query ? result.data : null
  const error =
    result?.query === query && result.revision === revision ? result.error : ''
  const refresh = () => setRevision((current) => current + 1)

  useEffect(() => {
    if (!active) return
    let current = true
    apiGet(query)
      .then((data) => {
        if (current) setResult({ query, revision, data })
      })
      .catch((e) => {
        if (current) setResult({ query, revision, error: e.message })
      })
    return () => {
      current = false
    }
  }, [active, query, revision])

  function updateVote(id, vote) {
    setResult((current) => {
      if (current?.query !== query || !current.data) return current
      return {
        ...current,
        data: {
          proposals: current.data.proposals.map((proposal) =>
            proposal.id === id
              ? { ...proposal, upvotes: vote.upvotes, voted: vote.voted }
              : proposal,
          ),
        },
      }
    })
  }
  const items = board?.proposals || []
  return (
    <div className="stack">
      <p className="meta">
        The Council considers upvotes and comments when drafting the workplan.
        The Council makes the final decision.
      </p>
      {writable && !canPost && (
        <div className="y27Banner">
          <p>Confirm your consultation tags before posting or commenting.</p>
          <A className="btn btn-primary" href={YOUNGO_2027_PATH + '/tags'}>
            Confirm your tags
          </A>
        </div>
      )}
      {canPost && <NewProposal cycleId={data.cycle.id} onCreated={refresh} />}
      <div className="y27Row">
        <select
          className="input"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          aria-label="Sort"
        >
          <option value="top">Most upvoted</option>
          <option value="new">Newest</option>
        </select>
        <select
          className="input"
          value={area}
          onChange={(e) => setArea(e.target.value)}
          aria-label="Goal area"
        >
          <option value="">All goal areas</option>
          {GOAL_AREAS.map((a) => (
            <option key={a.key} value={a.key}>
              {a.title}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <div className="y27Row" role="alert">
          <span className="y27Error">{error}</span>
          <Button sm onClick={refresh}>
            Retry
          </Button>
        </div>
      )}
      {!board && !error && (
        <p className="meta" role="status">
          Loading proposals…
        </p>
      )}
      {board && items.length === 0 && (
        <div className="y27Row">
          <p className="meta">
            {area ? 'No proposals in this goal area.' : 'No proposals yet.'}
          </p>
          {area && (
            <Button sm variant="ghost" onClick={() => setArea('')}>
              Show all goal areas
            </Button>
          )}
        </div>
      )}
      {items.map((proposal) => (
        <ProposalCard
          key={proposal.id}
          proposal={proposal}
          writable={writable}
          canPost={canPost}
          onChange={refresh}
          onVote={updateVote}
        />
      ))}
    </div>
  )
}
