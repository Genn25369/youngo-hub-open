import { A, Async } from '../../components/ui.jsx'
import { GysLinks } from '../../components/GysLinks.jsx'
import { gysLinksFor } from '../../content/gysLinks.js'
import { GysBrandHero } from '../../components/GysBrandHero.jsx'
import { statementForDisplay } from '../../../shared/gysPage.js'
import { useApi } from '../../lib/api.js'

export function SiteGys() {
  const query = useApi('/gys')
  return (
    <div className="siteMain">
      <Async query={query} skeletons={4}>
        {(gys) => {
          const view = statementForDisplay(gys)
          return (
            <>
              <GysBrandHero
                statement={view.current}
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
                  { href: '/gys', label: 'Open member workspace' },
                ]}
              />

              <GysLinks
                title="GYS links"
                headingId="gys-links-title"
                links={gysLinksFor('public', 'resources')}
              />

              <section
                className="siteSection"
                aria-labelledby="gys-process-heading"
              >
                <h2 id="gys-process-heading">
                  From local input to global advocacy
                </h2>
                <p className="siteSectionLead">
                  The GYS is a year-long policy process. Inputs from young
                  people, working groups, LCOYs, and RCOYs are synthesised,
                  endorsed around COY, and carried into COP advocacy.
                </p>
                <ol className="siteGysSteps">
                  {view.process.map((item, index) => (
                    <li key={item.step} className="card">
                      <span className="stepNum" aria-hidden>
                        {index + 1}
                      </span>
                      <div>
                        <h3>{item.step}</h3>
                        <p className="meta">{item.body}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              <GysLinks
                title="Join the GYS community"
                headingId="gys-community-title"
                lead="Follow the process and talk with other young people working on the statement."
                links={gysLinksFor('public', 'community')}
              />

              {view.updates?.length ? (
                <section
                  className="siteSection"
                  aria-labelledby="gys-updates-heading"
                >
                  <h2 id="gys-updates-heading">Process updates</h2>
                  <div className="stack">
                    {view.updates.map((item) => (
                      <article key={item.id} className="card">
                        <h3>{item.title}</h3>
                        <p className="meta">
                          {item.publishedAt
                            ? new Date(item.publishedAt).toLocaleDateString()
                            : ''}
                        </p>
                        <p className="meta">{item.body}</p>
                      </article>
                    ))}
                  </div>
                </section>
              ) : null}

              <p className="metaMuted sitePageFootnote">
                The Conference of Youth and its local and regional editions feed
                into the statement.{' '}
                <A href="/about/coy" className="inlineLink">
                  See the COY family
                </A>
                .
              </p>
            </>
          )
        }}
      </Async>
    </div>
  )
}
