import {
  TbCalendarDue as CalendarDue,
  TbExternalLink as ExternalLink,
  TbUsers as Users,
} from 'react-icons/tb'
import { useApi } from '../lib/api.js'
import { A, Skeletons } from './ui.jsx'

/** "Fri 18 Dec, 23:59 CET" in the action's own zone, plus the UTC time. */
export function formatActionDeadline(deadlineAt, deadlineZone) {
  const at = new Date(deadlineAt)
  let local
  try {
    local = new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: deadlineZone,
      timeZoneName: 'short',
    }).format(at)
  } catch {
    local = null
  }
  const utc = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(at)
  return { local, zone: deadlineZone, utc: `${utc} UTC` }
}

function daysLeft(deadlineAt, now) {
  const hours = (Date.parse(deadlineAt) - now) / 3_600_000
  if (hours < 24) return 'closes within 24 hours'
  const days = Math.floor(hours / 24)
  return `closes in ${days} day${days === 1 ? '' : 's'}`
}

/** Pure list, exported for tests. Drops anything already past its deadline. */
export function ThisWeekList({
  items,
  now = Date.now(),
  directoryHref,
  allHref,
  allLabel,
  pilotName,
}) {
  const live = (items || []).filter((item) => Date.parse(item.deadlineAt) > now)
  if (!live.length)
    return (
      <div className="thisWeekEmpty card cardTight" role="note">
        <p className="meta">
          <strong>No reviewed public actions close in the next 7 days.</strong>{' '}
          Working-group actions appear here only after a reviewer checks the
          official source, deadline and visibility
          {pilotName ? ` (pilot: ${pilotName} working group)` : ''}. Curated
          UNFCCC filings appear once they close within 7 days.
        </p>
        <p className="thisWeekEmptyLinks">
          <A href={directoryHref} className="btn btn-secondary btn-sm">
            <Users size={16} strokeWidth={1.75} aria-hidden />
            Browse the working-group directory
          </A>
          {allHref && (
            <A href={allHref} className="btn btn-secondary btn-sm">
              {allLabel || 'See all submissions'}
            </A>
          )}
        </p>
      </div>
    )
  return (
    <ul className="thisWeekList">
      {live.map((item) => {
        const when = formatActionDeadline(item.deadlineAt, item.deadlineZone)
        return (
          <li
            key={`${item.deadlineAt}:${item.title}`}
            className="thisWeekCard card"
          >
            <p className="thisWeekDue">
              <CalendarDue size={16} strokeWidth={1.75} aria-hidden />
              <span>
                <strong>
                  {when.local ? `${when.local}` : when.utc} · {when.zone}
                </strong>{' '}
                <span className="metaMuted">
                  ({when.utc} · {daysLeft(item.deadlineAt, now)})
                </span>
              </span>
            </p>
            <h3 className="thisWeekTitle">{item.title}</h3>
            <dl className="thisWeekMeta meta">
              <div>
                <dt>Owner team</dt>
                <dd>
                  {item.ownerTeam}
                  {item.workingGroup?.name
                    ? ` · ${item.workingGroup.name}`
                    : ''}
                </dd>
              </div>
              <div>
                <dt>Source</dt>
                <dd>
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {item.sourceLabel || item.sourceHost}{' '}
                    <ExternalLink size={12} strokeWidth={1.75} aria-hidden />
                  </a>
                </dd>
              </div>
            </dl>
            <a
              className="btn btn-primary btn-sm thisWeekAction"
              href={item.nextActionUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Next action: {item.nextActionLabel}
            </a>
          </li>
        )
      })}
    </ul>
  )
}

export function ThisWeek({
  directoryHref = '/about/working-groups',
  allHref,
  allLabel,
  headingLevel = 2,
}) {
  const query = useApi('/this-week', [], { publicRead: true })
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  return (
    <section className="thisWeek" aria-labelledby="this-week-title">
      <div className="thisWeekHead">
        <Heading id="this-week-title">This week</Heading>
        <A href={directoryHref} className="thisWeekDirectory">
          Working-group directory
        </A>
      </div>
      {query.loading ? (
        <Skeletons n={1} />
      ) : query.error ? (
        <div className="thisWeekEmpty card cardTight" role="note">
          <p className="meta">This week’s actions could not be loaded.</p>
          <p className="thisWeekEmptyLinks">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={query.retry}
            >
              Try again
            </button>
            <A href={directoryHref} className="btn btn-secondary btn-sm">
              Browse the working-group directory
            </A>
          </p>
        </div>
      ) : (
        <ThisWeekList
          items={query.data?.items}
          directoryHref={directoryHref}
          allHref={allHref}
          allLabel={allLabel}
          pilotName={query.data?.pilotWorkingGroup?.name}
        />
      )}
    </section>
  )
}
