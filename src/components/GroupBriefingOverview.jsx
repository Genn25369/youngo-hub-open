import { useEffect, useId, useState } from 'react'
import { apiGet } from '../lib/api.js'
import { friendlyPeriod } from '../lib/briefingPeriod.js'
import { useAccount } from '../lib/accountContext.jsx'
import { A } from './ui.jsx'
import { BriefingView, keyDates } from './NegotiationBriefing.jsx'
import {
  TbBook2 as Book,
  TbChevronDown as ChevronDown,
  TbChevronUp as ChevronUp,
  TbClipboardCheck as ClipboardCheck,
} from 'react-icons/tb'

// The working group Overview (/groups/:slug) shows the latest accepted
// negotiation briefing in a compact form, and, for reviewers, a card for each
// new-format briefing waiting for review. It uses the same member endpoints
// as the Member workspace, so the same visibility rules apply: signed-in,
// verified members can read accepted briefings, and only a working group
// contact, lead or Hub admin can see pending proposals.

const BRIEFING_FORMAT = 'wg-negotiation-briefing-v2'

function sectionsOf(briefing) {
  return Array.isArray(briefing?.sections) ? briefing.sections : []
}

function sectionById(briefing, id) {
  return sectionsOf(briefing).find((section) => section.id === id) || null
}

function ReviewCard({ slug, candidate }) {
  const briefing = candidate.briefing
  const period = friendlyPeriod(candidate.reportingPeriod || briefing?.period)
  const by = candidate.submittedByAgent
    ? `Submitted by agent ${candidate.submittedByAgent}`
    : 'Proposed for review'
  return (
    <article className="gbo-review" aria-label="New briefing to review">
      <p className="gbo-review-kicker">
        <ClipboardCheck size={20} strokeWidth={1.75} aria-hidden />
        New briefing to review
      </p>
      <h3 className="gbo-title">
        {briefing?.title || 'Working group briefing'}
      </h3>
      <p className="gbo-meta">
        {by}
        {period ? ` · ${period}` : ''}
        {candidate.edited ? ' · edited by a reviewer' : ''}
      </p>
      <p className="gbo-note">
        Members cannot see this briefing until it is accepted and applied.
      </p>
      <A
        className="btn btn-primary gbo-button"
        href={`/workspace/${encodeURIComponent(slug)}?review=${encodeURIComponent(candidate.id)}#wg-briefing`}
      >
        Review and edit
      </A>
    </article>
  )
}

const OUTCOME_LABELS = {
  adopted: 'Adopted',
  draft: 'Draft',
  deferred: 'Deferred',
  no_agreement: 'No agreement',
}

function OutcomeChipsPreview({ outcomes }) {
  if (!outcomes?.length) return null
  return (
    <ul className="nb-chips" aria-label="Key outcomes">
      {outcomes.map((outcome, index) => (
        <li
          key={index}
          className={`nb-chip nb-chip-${String(outcome.status || '').replace(/_/g, '-')}`}
        >
          <span className="nb-chip-status">
            {OUTCOME_LABELS[outcome.status] || outcome.statusLabel}
          </span>
          <span className="nb-chip-label">{outcome.label}</span>
        </li>
      ))}
    </ul>
  )
}

function CompactBriefing({ slug, data }) {
  const [open, setOpen] = useState(false)
  const fullId = useId()
  const briefing = data.briefing
  const last = sectionById(briefing, 'last_session')
  const period = friendlyPeriod(data.reportingPeriod)
  const deadlines = keyDates(briefing)
    .filter((item) => item.kind === 'deadline')
    .slice(0, 3)

  return (
    <section className="gbo-card" aria-labelledby={`${fullId}-title`}>
      <p className="gbo-kicker">
        <Book size={20} strokeWidth={1.75} aria-hidden />
        Working group briefing
      </p>
      <h2 className="gbo-title" id={`${fullId}-title`}>
        {briefing.title || 'Negotiation briefing'}
      </h2>
      <p className="gbo-meta">
        {period ? <span>{period}</span> : null}
        {data.version != null ? <span>Version {data.version}</span> : null}
      </p>

      {open ? (
        <div className="gbo-full" id={fullId}>
          <BriefingView briefing={briefing} />
        </div>
      ) : (
        <div className="gbo-compact" id={fullId}>
          <OutcomeChipsPreview outcomes={briefing.outcomes} />
          {last?.paragraphs?.[0] ? (
            <div className="gbo-block">
              <h3 className="gbo-block-title">
                {last.title || 'What happened last session'}
              </h3>
              <p className="gbo-text gbo-clamp">{last.paragraphs[0].text}</p>
            </div>
          ) : null}
          {deadlines.length ? (
            <div className="gbo-block">
              <h3 className="gbo-block-title">Next deadlines</h3>
              <ul className="gbo-deadlines">
                {deadlines.map((item, index) => (
                  <li key={index}>
                    <span className="gbo-deadline-date">
                      {new Date(`${item.date}T00:00:00Z`).toLocaleDateString(
                        'en-GB',
                        {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          timeZone: 'UTC',
                        },
                      )}
                    </span>
                    <span>{item.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}

      <div className="gbo-footer">
        <button
          type="button"
          className="btn btn-secondary gbo-button"
          aria-expanded={open}
          aria-controls={fullId}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? 'Show less' : 'Read full briefing'}
          {open ? (
            <ChevronUp size={18} strokeWidth={1.75} aria-hidden />
          ) : (
            <ChevronDown size={18} strokeWidth={1.75} aria-hidden />
          )}
        </button>
        <A
          className="btn btn-ghost gbo-button"
          href={`/workspace/${encodeURIComponent(slug)}#wg-briefing`}
        >
          Open in workspace
        </A>
      </div>
    </section>
  )
}

export function GroupBriefingOverview({ slug }) {
  const { account } = useAccount()
  const signedIn = Boolean(account)
  const [briefing, setBriefing] = useState(null)
  const [pending, setPending] = useState([])

  useEffect(() => {
    let alive = true
    setBriefing(null)
    setPending([])
    if (!signedIn || !slug) return undefined
    const base = `/member/collective/${encodeURIComponent(slug)}`
    apiGet(`${base}/briefing`)
      .then(async (data) => {
        if (!alive || !data || typeof data !== 'object') return
        setBriefing(data)
        if (!(data.canReview ?? data.can_review)) return
        try {
          const list = await apiGet(`${base}/candidates`)
          if (!alive) return
          const rows = Array.isArray(list?.candidates) ? list.candidates : []
          setPending(
            rows.filter(
              (row) =>
                row.state === 'proposed' &&
                row.structured &&
                row.briefing &&
                (row.briefing.format == null ||
                  row.briefing.format === BRIEFING_FORMAT),
            ),
          )
        } catch {
          // Reviewers who cannot load the queue simply see no review card.
        }
      })
      .catch(() => {
        // Signed out, not verified, or unavailable: show nothing here.
      })
    return () => {
      alive = false
    }
  }, [slug, signedIn])

  if (!briefing) return null
  const accepted =
    briefing.version != null &&
    briefing.briefing &&
    (briefing.briefing.format == null ||
      briefing.briefing.format === BRIEFING_FORMAT)
  if (!accepted && !pending.length) return null

  return (
    <div className="gbo" id="wg-briefing-overview">
      {pending.map((candidate) => (
        <ReviewCard key={candidate.id} slug={slug} candidate={candidate} />
      ))}
      {accepted ? <CompactBriefing slug={slug} data={briefing} /> : null}
    </div>
  )
}
