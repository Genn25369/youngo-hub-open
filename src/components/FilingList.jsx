import { A } from './ui.jsx'
import { fmtDay } from '../lib/time.js'
import { closingSoonFilings, filingCountdown } from '../lib/homeAgenda.js'

const BONN = 'Europe/Berlin'

function bonnDay(iso) {
  return fmtDay(iso, BONN)
}

export function FilingList({ filings, labelledBy }) {
  if (!filings?.length) return null
  const next = filings.find((filing) => filing.deadlineAt)?.slug
  return (
    <ol className="filingList" aria-labelledby={labelledBy}>
      {filings.map((filing) => (
        <li
          key={filing.slug}
          className={filing.slug === next ? 'is-next' : undefined}
        >
          {filing.deadlineAt ? (
            <time className="filingDate mono" dateTime={filing.deadlineAt}>
              {bonnDay(filing.deadlineAt)}
            </time>
          ) : (
            <span className="filingDate mono">SB66</span>
          )}
          <div className="filingBody">
            {filing.calendarHref ? (
              <A className="filingTitle" href={filing.calendarHref}>
                {filing.title}
              </A>
            ) : (
              <p className="filingTitle">{filing.title}</p>
            )}
            {filing.summary && (
              <details>
                <summary>Details</summary>
                <p className="filingSummary">{filing.summary}</p>
              </details>
            )}
            <p className="filingMeta">
              {filing.wg ? (
                <A href={`/groups/${filing.wg.slug}`}>{filing.wg.name}</A>
              ) : (
                <span>{filing.owner}</span>
              )}
              {filing.draftDueAt && (
                <span>Draft {bonnDay(filing.draftDueAt)}</span>
              )}
              {filing.signOffAt && (
                <span>Sign-off {bonnDay(filing.signOffAt)}</span>
              )}
              {!filing.deadlineAt && <span>No date yet</span>}
            </p>
          </div>
          {filing.portalUrl && (
            <a
              className="filingPortal"
              href={filing.portalUrl}
              target="_blank"
              rel="noreferrer"
            >
              {filing.linkLabel || 'Open the portal'}
            </a>
          )}
        </li>
      ))}
    </ol>
  )
}

/** Home: the next few deadlines as scannable cards; /submissions holds the full list. */
export function ClosingSoonCards({ filings, now, labelledBy, limit = 4 }) {
  const shown = closingSoonFilings(filings, now, limit)
  if (!shown.length) return null
  const first = shown[0]
  return (
    <ul className="filingCards" aria-labelledby={labelledBy}>
      {shown.map((filing) => {
        const isNext = filing === first && Boolean(filing.deadlineAt)
        const pill = filingCountdown(filing.deadlineAt, now, { next: isNext })
        return (
          <li
            key={filing.slug}
            className={`filingCard${isNext ? ' is-next' : ''}`}
          >
            <div className="filingCardTop">
              {filing.deadlineAt ? (
                <time className="filingDate mono" dateTime={filing.deadlineAt}>
                  {bonnDay(filing.deadlineAt)}
                </time>
              ) : (
                <span className="filingDate mono">SB66</span>
              )}
              <span className={`filingPill tone-${pill.tone}`}>
                {pill.label}
              </span>
            </div>
            {filing.calendarHref ? (
              <A className="filingTitle" href={filing.calendarHref}>
                {filing.title}
              </A>
            ) : (
              <p className="filingTitle">{filing.title}</p>
            )}
            <p className="filingSummary filingCardSummary">{filing.summary}</p>
            <div className="filingCardFoot">
              {filing.wg ? (
                <A className="filingCardWg" href={`/groups/${filing.wg.slug}`}>
                  {filing.wg.name}
                </A>
              ) : (
                <span className="filingCardWg">{filing.owner}</span>
              )}
              {filing.portalUrl && (
                <a
                  className="filingPortal"
                  href={filing.portalUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {filing.linkLabel || 'Open portal'}
                </a>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
