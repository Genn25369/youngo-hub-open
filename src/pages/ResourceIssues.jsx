import { WORKING_GROUPS } from '../../shared/workingGroups.js'
import {
  freshnessState,
  REVIEW_INTERVALS,
  DEFAULT_REVIEW_DAYS,
} from '../../shared/resourceFreshness.js'
import { SplitInspector } from '../components/SplitInspector.tsx'
import { TbShieldCheck as ReviewIcon } from 'react-icons/tb'
import { regionLabel } from '../lib/regions.js'
import { useState } from 'react'
import {
  RESOURCE_ISSUE_KINDS,
  RESOURCE_PATHWAYS,
  RESOURCE_TYPES,
  resourceLabel,
} from '../../shared/resourceHub.js'
import {
  ResourceCard,
  ResourceSubmissionPanel,
} from '../components/ResourceHub.jsx'
import {
  A,
  Async,
  Button,
  Empty,
  ErrorCard,
  PageHeader,
} from '../components/ui.jsx'
import { useAccount } from '../lib/accountContext.jsx'
import { apiPost, useApi } from '../lib/api.js'

export function ResourceIssues() {
  const { account } = useAccount()
  if (!account?.access?.capabilities?.includes('content.review'))
    return (
      <Empty
        title="Content Publisher access required"
        body="Content Publishers verify resource links and resolve reports. Members can report issues from the catalogue."
      />
    )
  return <ResourceQueue account={account} />
}

function ResourceQueue({ account }) {
  const query = useApi('/member/resources/issues')
  const [filter, setFilter] = useState('needs_verification')
  const [team, setTeam] = useState('all')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const [correction, setCorrection] = useState(null)
  const [limit, setLimit] = useState(12)
  const [message, setMessage] = useState('')
  const data = query.data
  const dueCount =
    data?.items.filter((i) => i.verification.recheckDue).length || 0
  const checked =
    data?.items.filter(
      (i) => freshnessState(i.verification).state === 'checked',
    ).length || 0
  const total =
    data?.items.filter((i) => i.verification.status !== 'retired').length || 0
  const items =
    (filter === 'submissions' ? data?.submissions : data?.items)?.filter(
      (item) => {
        const title = item.title || item.payload.title
        if (!title.toLowerCase().includes(search.trim().toLowerCase()))
          return false
        if (filter === 'submissions') return true
        const v = item.verification
        if (team !== 'all' && team !== v.ownerTeam) return false
        if (filter === 'reported') return v.openIssues > 0
        if (filter === 'due') return v.recheckDue
        if (filter === 'verified') return freshnessState(v).state === 'checked'
        return v.status === filter
      },
    ) || []
  if (filter !== 'submissions')
    items.sort(
      (a, b) =>
        b.verification.openIssues - a.verification.openIssues ||
        (a.verification.recheckAt || '').localeCompare(
          b.verification.recheckAt || '',
        ),
    )
  function saved(text) {
    setSelected(null)
    setMessage(text)
    query.retry()
  }
  return (
    <div>
      <PageHeader
        icon={ReviewIcon}
        title="Resource issues & verification"
        description="Content Publishers own this queue. Ask Science Working Group contributors for subject expertise when needed. Check the link, relevance, and tags before verifying."
        action={
          <A className="btn btn-secondary" href="/resources">
            Back to resources
          </A>
        }
      />
      {message && (
        <p className="noticeBanner" role="status">
          {message}
        </p>
      )}
      {data && (
        <p className="meta">
          {checked} of {total} published resources have a current check.{' '}
          {dueCount} due for recheck.
        </p>
      )}
      <div className="resourceQueueFilters">
        <label>
          Queue
          <select
            className="input"
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value)
              setLimit(12)
              setSelected(null)
            }}
          >
            <option value="needs_verification">
              Needs verification (
              {data?.items.filter(
                (i) => i.verification.status === 'needs_verification',
              ).length || 0}
              )
            </option>
            <option value="due">Recheck due ({dueCount})</option>
            <option value="reported">
              Reported issues ({data?.issues.length || 0})
            </option>
            <option value="submissions">
              New submissions & edits ({data?.submissions.length || 0})
            </option>
            <option value="needs_changes">Needs attention</option>
            <option value="verified">Verified</option>
            <option value="retired">Retired</option>
          </select>
        </label>
        {filter !== 'submissions' && (
          <label>
            Review team
            <select
              className="input"
              value={team}
              onChange={(e) => {
                setTeam(e.target.value)
                setSelected(null)
                setLimit(12)
              }}
            >
              <option value="all">All teams</option>
              <TeamOptions />
            </select>
          </label>
        )}
        <label>
          Search titles
          <input
            className="input"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setLimit(12)
            }}
            placeholder="Find a resource"
          />
        </label>
      </div>
      {correction && (
        <ResourceSubmissionPanel
          key={correction.slug}
          initialResource={correction}
          onCancel={() => {
            setCorrection(null)
            query.retry()
          }}
        />
      )}
      <div className={`splitWorkspace${selected ? ' has-inspector' : ''}`}>
        <div className="splitWorkspaceList">
          <Async query={query}>
            {() =>
              items.length ? (
                <>
                  <p className="metaMuted" role="status">
                    {items.length} resources in this queue
                  </p>
                  <div className="cardGrid resourceHubGrid">
                    {items.slice(0, limit).map((item) => (
                      <ResourceCard
                        key={item.slug || item.id}
                        resource={item.payload || item}
                        onReview={() => {
                          setSelected(item)
                          setMessage('')
                        }}
                      />
                    ))}
                  </div>
                  {items.length > limit && (
                    <div className="resourceLoadMore">
                      <Button
                        variant="secondary"
                        onClick={() => setLimit((value) => value + 12)}
                      >
                        Show more
                      </Button>
                    </div>
                  )}
                </>
              ) : (
                <Empty
                  title="Queue clear"
                  body="There are no matching resources in this queue."
                />
              )
            }
          </Async>
        </div>
        {selected && filter === 'submissions' && (
          <SplitInspector
            title="Review resource submission"
            backLabel="Back to queue"
            onClose={() => setSelected(null)}
          >
            <SubmissionReview
              key={selected.id}
              item={selected}
              account={account}
              onClose={() => setSelected(null)}
              onSaved={saved}
            />
          </SplitInspector>
        )}
        {selected && filter !== 'submissions' && (
          <SplitInspector
            title="Verify resource"
            backLabel="Back to queue"
            onClose={() => setSelected(null)}
          >
            <LinkReview
              key={selected.slug + selected.fingerprint}
              item={selected}
              issues={(data?.issues || []).filter(
                (i) => i.resourceSlug === selected.slug,
              )}
              previous={data?.reviews.find(
                (i) => i.resourceSlug === selected.slug,
              )}
              onClose={() => setSelected(null)}
              onSaved={saved}
              onCorrect={() => {
                setCorrection(selected)
                setSelected(null)
              }}
            />
          </SplitInspector>
        )}
      </div>
    </div>
  )
}

function TeamOptions() {
  return (
    <>
      <option value="publishers">Content Publishers</option>
      {WORKING_GROUPS.map((g) => (
        <option key={g.slug} value={g.slug}>
          {g.name}
        </option>
      ))}
    </>
  )
}
function LinkReview({ item, issues, previous, onClose, onSaved, onCorrect }) {
  const [ownerTeam, setOwnerTeam] = useState(
    item.verification.ownerTeam || 'publishers',
  )
  const [reviewDays, setReviewDays] = useState(
    item.verification.reviewDays || DEFAULT_REVIEW_DAYS,
  )
  const [checks, setChecks] = useState({
    link: false,
    description: false,
    tags: false,
  })
  const [status, setStatus] = useState('verified')
  const [note, setNote] = useState('')
  const [resolved, setResolved] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await apiPost(`/member/resources/${item.slug}/verify`, {
        fingerprint: item.fingerprint,
        status,
        note,
        checks,
        ownerTeam,
        reviewDays,
        resolvedIssueIds: resolved,
      })
      onSaved(
        status === 'retired'
          ? 'Resource retired from the public catalogue.'
          : 'Review saved. The catalogue now shows the updated verification state.',
      )
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="card resourceSubmissionForm resourceReview"
      onSubmit={submit}
    >
      <h2>{item.title}</h2>
      <a
        className="inlineLink resourceDestination"
        href={item.url}
        target="_blank"
        rel="noreferrer"
      >
        {item.url} ↗
      </a>
      <p>{item.summary}</p>
      <p className="meta">
        {resourceLabel(RESOURCE_PATHWAYS, item.pathway)} ·{' '}
        {resourceLabel(RESOURCE_TYPES, item.type)} · {item.topics.join(', ')} ·{' '}
        {regionLabel(item.region)} · {item.language}
      </p>
      {item.source && (
        <p className="metaMuted">
          Imported from{' '}
          <a
            className="inlineLink"
            target="_blank"
            rel="noreferrer"
            href={`${item.source.repository}/blob/${item.source.commit}/${item.source.path}`}
          >
            Climate Resource Hub
          </a>
          . Original group: {item.source.category} / {item.source.subcategory}.
          The source listing date is not a verification date.
        </p>
      )}
      {previous && (
        <p className="contentReviewNote">
          Previous review by {previous.reviewerName || 'a Content Publisher'} (
          {new Date(previous.reviewedAt).toLocaleDateString()}): {previous.note}
        </p>
      )}
      {issues.length > 0 && (
        <fieldset className="resourceTopicPicker">
          <legend>Open reports</legend>
          {issues.map((issue) => (
            <label key={issue.id} className="resourceCheck resourceIssue">
              <input
                type="checkbox"
                checked={resolved.includes(issue.id)}
                onChange={(event) =>
                  setResolved(
                    event.target.checked
                      ? [...resolved, issue.id]
                      : resolved.filter((id) => id !== issue.id),
                  )
                }
              />
              <span>
                <strong>
                  {
                    RESOURCE_ISSUE_KINDS.find((k) => k.value === issue.kind)
                      ?.label
                  }
                </strong>{' '}
                — {issue.detail}
                <small className="metaMuted">
                  {' '}
                  Select only if your review resolves this report.
                </small>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <fieldset className="resourceTopicPicker">
        <legend>Human verification</legend>
        {[
          [
            'link',
            'I opened the destination and it is accessible and appropriate.',
          ],
          [
            'description',
            'The title and description accurately explain a useful climate resource.',
          ],
          [
            'tags',
            'The pathway, topic tags, type, region, and language are appropriate.',
          ],
        ].map(([key, label]) => (
          <label className="resourceCheck" key={key}>
            <input
              type="checkbox"
              checked={checks[key]}
              onChange={(event) =>
                setChecks((current) => ({
                  ...current,
                  [key]: event.target.checked,
                }))
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      <label>
        Result
        <select
          className="input"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="verified">Verified</option>
          <option value="needs_changes">
            Needs attention — keep visible with warning
          </option>
          <option value="retired">Retire — hide from public catalogue</option>
        </select>
      </label>
      <label>
        Responsible team
        <select
          className="input"
          value={ownerTeam}
          onChange={(e) => setOwnerTeam(e.target.value)}
        >
          <TeamOptions />
        </select>
      </label>
      {status === 'verified' && (
        <label>
          Recheck after
          <select
            className="input"
            value={reviewDays}
            onChange={(e) => setReviewDays(Number(e.target.value))}
          >
            {REVIEW_INTERVALS.map((days) => (
              <option value={days} key={days}>
                {days} days
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Review note
        <textarea
          className="input textarea"
          required
          minLength={8}
          maxLength={2000}
          rows={3}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Record current guidance, language, access barriers and any accessible alternative."
        />
      </label>
      <p className="metaMuted">
        Edits need independent publication. Saving “needs attention” keeps
        reports open.
      </p>
      {error && <ErrorCard message={error} />}
      <div className="resourceCardActions">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save review'}
        </Button>
        <Button variant="secondary" onClick={onCorrect}>
          Suggest correction
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function SubmissionReview({ item, account, onClose, onSaved }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [checked, setChecked] = useState(false)
  async function act(decision) {
    setBusy(true)
    setError('')
    try {
      const endpoint = decision === 'publish' ? 'publish' : 'review'
      await apiPost(`/member/content/drafts/${item.id}/${endpoint}`, {
        decision,
        note,
      })
      onSaved(
        decision === 'publish'
          ? 'Resource published. Complete its link verification in the verification queue.'
          : 'Submission review saved.',
      )
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }
  const own = item.createdBy === account.id
  return (
    <section className="card resourceSubmissionForm resourceReview">
      <h2>{item.payload.title}</h2>
      <a
        className="inlineLink resourceDestination"
        href={item.payload.url}
        target="_blank"
        rel="noreferrer"
      >
        {item.payload.url} ↗
      </a>
      <p>{item.payload.summary}</p>
      <p className="meta">
        {resourceLabel(RESOURCE_PATHWAYS, item.payload.pathway)} ·{' '}
        {resourceLabel(RESOURCE_TYPES, item.payload.type)} ·{' '}
        {(item.payload.topics || [item.payload.topic]).join(', ')} ·{' '}
        {regionLabel(item.payload.region)} · {item.payload.language}
      </p>
      <p className="metaMuted">
        Submitted by {item.creatorName || 'a member'} ·{' '}
        {item.status === 'approved'
          ? 'Approved, awaiting publication'
          : 'Awaiting review'}
      </p>
      {item.reviewNote && (
        <p className="contentReviewNote">{item.reviewNote}</p>
      )}
      {own ? (
        <p className="noticeBanner">
          Another Content Publisher must review and publish your submission.
        </p>
      ) : (
        <>
          <label className="resourceCheck">
            <input
              type="checkbox"
              checked={checked}
              onChange={(event) => setChecked(event.target.checked)}
            />
            I checked the destination, description, and tags.
          </label>
          <label>
            Feedback
            <textarea
              className="input textarea"
              maxLength={2000}
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="resourceCardActions">
            {item.status === 'approved' ? (
              <Button
                variant="primary"
                disabled={busy || !checked}
                onClick={() => act('publish')}
              >
                Publish resource
              </Button>
            ) : (
              <>
                <Button
                  variant="primary"
                  disabled={busy || !checked}
                  onClick={() => act('approve')}
                >
                  Approve
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy || note.trim().length < 3}
                  onClick={() => act('request_changes')}
                >
                  Request changes
                </Button>
                <Button
                  variant="ghost"
                  disabled={busy || note.trim().length < 3}
                  onClick={() => act('reject')}
                >
                  Reject
                </Button>
              </>
            )}
          </div>
        </>
      )}
      {error && <ErrorCard message={error} />}
      <Button variant="ghost" onClick={onClose}>
        Close review
      </Button>
    </section>
  )
}
