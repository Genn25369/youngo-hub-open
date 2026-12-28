import { roleKindLabel } from '../../../shared/representation.js'
import { A, Async } from '../../components/ui.jsx'
import { useApi } from '../../lib/api.js'
import { usePath } from '../../lib/router.js'

const STATUS_LABEL = {
  announced: 'Announced',
  open: 'Open',
  closed: 'Closed',
  decided: 'Decided',
  withdrawn: 'Withdrawn',
}

function RoundBody({ round }) {
  return (
    <article className="card cardTight stack">
      <p className="pageEyebrow">
        {STATUS_LABEL[round.status] || round.status}
      </p>
      <h2>
        <A href={`/about/representation/${round.slug}`} className="inlineLink">
          {round.roleTitle}
        </A>
      </h2>
      <p className="meta">
        {roleKindLabel(round.roleKind)} · {round.bodyLabel}
      </p>
      <p>{round.eligibility}</p>
      {round.applicantCount != null && (
        <p className="meta">{round.applicantCount} people applied.</p>
      )}
      {round.appointed?.length > 0 && (
        <ul className="profileList">
          {round.appointed.map((person) => (
            <li key={`${person.holderName}-${person.title}`}>
              {person.holderName} · {person.title}
            </li>
          ))}
        </ul>
      )}
      {round.rationale && <p>{round.rationale}</p>}
      {round.conflictNote && (
        <p className="meta">Conflict note: {round.conflictNote}</p>
      )}
      {round.withdrawReason && (
        <p className="meta">Withdrawn: {round.withdrawReason}</p>
      )}
      {round.recorderName && (
        <p className="meta">Recorded by {round.recorderName}</p>
      )}
      {round.report && (
        <div>
          <h3>Report</h3>
          <p style={{ whiteSpace: 'pre-wrap' }}>{round.report}</p>
        </div>
      )}
      {round.status === 'open' && (
        <p className="meta">
          {round.applyUrl ? (
            <a
              href={round.applyUrl}
              className="inlineLink"
              target="_blank"
              rel="noreferrer"
            >
              Apply externally
            </a>
          ) : null}{' '}
          <A href="/gct/selections" className="inlineLink">
            Apply with a Hub account
          </A>
        </p>
      )}
    </article>
  )
}

export function SiteRepresentation() {
  const path = usePath()
  const slug = path.replace(/^\/about\/representation\/?/, '').split('/')[0]
  const query = useApi(
    slug ? `/representation/${slug}` : '/representation',
    [slug],
    { publicRead: true },
  )

  return (
    <div className="siteMain">
      <header className="sitePageHeader">
        <p className="pageEyebrow">Constituency record</p>
        <h1>Representation</h1>
        <p className="sitePageLead">
          Published selections, who currently represents YOUNGO, and the reports
          from decided rounds.
        </p>
      </header>
      <Async query={query}>
        {(data) =>
          slug ? (
            <RoundBody round={data} />
          ) : (
            <div className="stack">
              {data.standingNote && (
                <p className="card cardTight">{data.standingNote}</p>
              )}
              <section className="stack">
                <h2>Current representation</h2>
                {data.current?.length ? (
                  data.current.map((role) => (
                    <article key={role.id} className="card cardTight">
                      <strong>{role.holderName}</strong>
                      <p className="meta">
                        {role.title} · {role.bodyLabel}
                        {role.roundSlug ? (
                          <>
                            {' '}
                            ·{' '}
                            <A
                              href={`/about/representation/${role.roundSlug}`}
                              className="inlineLink"
                            >
                              Selection
                            </A>
                          </>
                        ) : null}
                      </p>
                    </article>
                  ))
                ) : (
                  <p className="meta">Confirmed roles will appear here.</p>
                )}
              </section>
              <section className="stack">
                <h2>Selections</h2>
                {data.rounds?.length ? (
                  data.rounds.map((round) => (
                    <RoundBody key={round.slug} round={round} />
                  ))
                ) : (
                  <p className="meta">Published rounds will appear here.</p>
                )}
              </section>
              {data.actions?.length > 0 && (
                <section className="stack">
                  <h2>Public meeting actions</h2>
                  {data.actions.map((action) => (
                    <article key={action.id} className="card cardTight">
                      <strong>{action.title}</strong>
                      <p className="meta">
                        {action.meetingTitle} · {action.bodyLabel} ·{' '}
                        {action.status}
                        {action.ownerName ? ` · ${action.ownerName}` : ''}
                      </p>
                    </article>
                  ))}
                </section>
              )}
            </div>
          )
        }
      </Async>
    </div>
  )
}
