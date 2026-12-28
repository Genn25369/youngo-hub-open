import { useApi } from '../lib/api.js'
import { statementForDisplay } from '../../shared/gysPage.js'
import { Async, LifecycleTiming, Section } from '../components/ui.jsx'
import { GysBrandHero } from '../components/GysBrandHero.jsx'
import { GysLinks } from '../components/GysLinks.jsx'
import { gysLinksFor } from '../content/gysLinks.js'
import { GysSignup } from '../components/GysSignup.jsx'
import { DestinationIcon } from '../components/DestinationLink.jsx'
import {
  TbArrowRight as ArrowRight,
  TbArrowUpRight as ArrowUpRight,
} from 'react-icons/tb'

const PRIORITY_GROUP_ORDER = [
  'Climate ambition',
  'Justice and resilience',
  'Participation and rights',
]

function groupPriorities(priorities) {
  return PRIORITY_GROUP_ORDER.map((name) => ({
    name,
    items: priorities.filter((priority) => {
      if (priority.group) return priority.group === name
      if (/NDC|energy/i.test(priority.title)) return name === 'Climate ambition'
      if (/finance|adaptation|loss/i.test(priority.title)) {
        return name === 'Justice and resilience'
      }
      return name === 'Participation and rights'
    }),
  })).filter((group) => group.items.length > 0)
}

export function Statement() {
  const query = useApi('/gys')

  return (
    <div className="statementDesk">
      <Async query={query} skeletons={4}>
        {(gys) => {
          const view = statementForDisplay(gys)
          const current = view.current
          const priorityGroups = groupPriorities(view.priorities)
          return (
            <>
              <GysBrandHero
                statement={current}
                actions={[
                  {
                    href: 'https://gys.youngohub.org/',
                    label: 'Read the 2026 statement',
                    primary: true,
                    external: true,
                  },
                  {
                    href: 'https://gys.youngohub.org/cop31.html',
                    label: 'COP31 outcomes',
                    external: true,
                  },
                ]}
              />

              <GysLinks title="GYS links" links={gysLinksFor('member')} />

              <section
                className="card gysOverview"
                aria-label="Current edition"
              >
                <div className="gysFacts">
                  <div>
                    <p className="metaMuted">Edition</p>
                    <strong>{current.edition}</strong>
                  </div>
                  <div>
                    <p className="metaMuted">Prepared in</p>
                    <strong>{current.location}</strong>
                  </div>
                  <div>
                    <p className="metaMuted">Climate conference</p>
                    <strong>{current.targetSession}</strong>
                  </div>
                </div>
                <p className="meta">{current.note}</p>
                <div className="gysResources" aria-label="Available resources">
                  {current.inputsDeadlineAt && (
                    <LifecycleTiming
                      iso={current.inputsDeadlineAt}
                      label="Inputs close"
                    />
                  )}
                  {current.inputsUrl && (
                    <a
                      className="btn btn-primary btn-sm"
                      href={current.inputsUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <DestinationIcon url={current.inputsUrl} size={16} />
                      Submit inputs
                    </a>
                  )}
                  {current.releaseUrl && (
                    <a
                      className="btn btn-ghost btn-sm"
                      href={current.releaseUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <DestinationIcon url={current.releaseUrl} size={16} />
                      UNFCCC background
                    </a>
                  )}
                </div>
                <div className="gysParticipation">
                  <GysSignup embedded />
                </div>
              </section>

              {priorityGroups.length ? (
                <Section label={`${current.year} policy priorities`}>
                  <div className="gysPriorityGroups">
                    {priorityGroups.map((group) => (
                      <article
                        key={group.name}
                        className="card gysPriorityGroup"
                      >
                        <p className="pageEyebrow">{group.name}</p>
                        <ul className="gysPriorityList">
                          {group.items.map((priority) => (
                            <li key={priority.title} className="gysPriority">
                              <h3>{priority.title}</h3>
                              <p className="meta">{priority.body}</p>
                            </li>
                          ))}
                        </ul>
                      </article>
                    ))}
                  </div>
                </Section>
              ) : null}

              <Section label="How the statement is developed">
                <ol className="gysSteps">
                  {view.process.map((item, index) => (
                    <li key={item.step} className="card gysStep">
                      <div className="gysStepHeading">
                        <span className="stepNum" aria-hidden>
                          {index + 1}
                        </span>
                        <h3>{item.step}</h3>
                      </div>
                      <p className="meta">{item.body}</p>
                      {index < view.process.length - 1 && (
                        <span
                          className="gysStepArrow gysStepArrowRight"
                          aria-hidden
                        >
                          <ArrowRight size={18} strokeWidth={1.75} />
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              </Section>

              {view.updates?.length ? (
                <Section label="Process updates">
                  <div className="stack">
                    {view.updates.map((item) => (
                      <article key={item.id} className="card cardTight">
                        <h3>{item.title}</h3>
                        <p className="metaMuted">
                          {item.publishedAt
                            ? new Date(item.publishedAt).toLocaleDateString()
                            : ''}
                        </p>
                        <p className="meta">{item.body}</p>
                      </article>
                    ))}
                  </div>
                </Section>
              ) : null}

              <Section label="Previous statements">
                <div className="gysArchiveGrid">
                  {[...view.archive]
                    .sort((a, b) => Number(a.year) - Number(b.year))
                    .map((archive) => (
                      <article
                        key={archive.edition}
                        className="card cardTight gysArchiveItem"
                      >
                        <div>
                          <h3>{archive.edition}</h3>
                          <p className="metaMuted">
                            {archive.year} · {archive.host}
                          </p>
                        </div>
                        <div className="gysArchiveLinks">
                          {archive.links.map((link) => (
                            <a
                              key={link.url}
                              className="btn btn-ghost btn-sm"
                              href={link.url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <DestinationIcon
                                url={link.url}
                                size={17}
                                className="gysArchiveLinkIcon"
                              />
                              <span>{link.label}</span>
                              <ArrowUpRight
                                size={16}
                                strokeWidth={1.75}
                                aria-hidden
                              />
                            </a>
                          ))}
                        </div>
                      </article>
                    ))}
                </div>
              </Section>
            </>
          )
        }}
      </Async>
    </div>
  )
}
