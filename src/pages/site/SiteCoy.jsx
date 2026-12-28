import { regionLabel } from '../../lib/regions.js'
import {
  TbCalendar as CalendarDays,
  TbChevronRight as ChevronRight,
  TbWorld as Globe,
  TbMap as Map,
  TbMapPin as MapPin,
  TbVideo as Video,
  TbArrowUpRight as ArrowUpRight,
} from 'react-icons/tb'
import { A, Async, Empty } from '../../components/ui.jsx'
import { COY_CURRENT, COY_SITE_LINKS } from '../../content/connect.js'
import { useApi } from '../../lib/api.js'
import { coyDisplayStatus } from '../../../shared/coyStatus.js'

const FORMATS = [
  {
    icon: Globe,
    title: 'COY — the global Conference of Youth',
    body: 'YOUNGO’s flagship annual gathering of children and youth, co-organised with local youth-led hosts in the COP host country. It started in 2005 and usually runs for three days in the COP city, in the week before the COP, to prepare young people for the negotiations.',
  },
  {
    icon: Map,
    title: 'RCOY — Regional COY',
    body: 'Regional Conferences of Youth bring LCOY inputs together by UN region, draft a Regional Youth Statement (RYS), and feed that into the Global Youth Statement.',
  },
  {
    icon: MapPin,
    title: 'LCOY — Local COY',
    body: 'National and sub-national gatherings hosted by children and young people. Each LCOY builds a National Youth Statement (NYS) for home advocacy and for the global statement.',
  },
  {
    icon: Video,
    title: 'vCOY — virtual COY',
    body: 'The virtual Conference of Youth keeps the process open year-round, in line with YOUNGO’s mandate and policy processes aimed towards the UN and especially the UNFCCC.',
  },
]

const STATUS_LABEL = {
  announced: ['chip-neutral', 'Announced'],
  endorsed: ['chip-neutral', 'Endorsed'],
  underway: ['chip-accent', 'Under way'],
  registration_open: ['chip-accent', 'Registration open'],
  applications_open: ['chip-warn', 'Applications open'],
  applications_closed: ['chip-neutral', 'Applications closed'],
  registration_closed: ['chip-neutral', 'Registration closed'],
  concluded: ['chip-neutral', 'Concluded'],
  cancelled: ['chip-danger', 'Cancelled'],
}

function CoyRow({ coy }) {
  const status = coyDisplayStatus(coy)
  const [chipClass, chipLabel] = STATUS_LABEL[status] || [
    'chip-neutral',
    status,
  ]
  const place = [coy.city, coy.country].filter(Boolean).join(', ')
  return (
    <li className="siteCoyRow">
      <div className="siteCoyIdentity">
        <h3>{coy.title}</h3>
        <p className="metaMuted">
          {coy.type === 'coy'
            ? 'Global Conference of Youth'
            : coy.type === 'rcoy'
              ? 'Regional Conference of Youth'
              : coy.type === 'lcoy'
                ? 'Local Conference of Youth'
                : 'Conference of Youth'}
          {place ? ` · ${place}` : ''}
          {coy.region && !place
            ? ` · ${regionLabel(coy.region)}`
            : coy.region && place
              ? ` (${regionLabel(coy.region)})`
              : ''}
        </p>
      </div>
      <span className={`chip ${chipClass}`}>{chipLabel}</span>
    </li>
  )
}

export function SiteCoy() {
  const query = useApi('/coys')

  return (
    <div className="siteMain">
      <header className="sitePageHeader">
        <p className="pageEyebrow">The annual gathering</p>
        <h1>The Conference of Youth</h1>
        <p className="sitePageLead">
          The Conference of Youth (COY) is YOUNGO’s flagship annual gathering of
          children and youth, held since 2005. It takes place in the COP host
          city in the week before the COP, co-organised with local youth-led
          host organisations, so that young people can plan and strategise for
          the negotiations ahead. Local and regional editions feed into it, and
          its work includes the Global Youth Statement presented at the COP.
        </p>
      </header>

      <section className="siteSection" aria-labelledby="formats-heading">
        <div className="siteSectionHeadingRow">
          <h2 id="formats-heading">The COY family</h2>
          <a
            className="btn btn-secondary btn-sm"
            href="https://climatecoy.com/"
            target="_blank"
            rel="noreferrer noopener"
          >
            Official COY site
            <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden />
          </a>
        </div>
        <div className="cardGrid">
          {FORMATS.map(({ icon: Icon, title, body }) => (
            <article key={title} className="card siteFormatCard">
              <span className="iconTile" aria-hidden>
                <Icon size={20} strokeWidth={1.75} />
              </span>
              <h3>{title}</h3>
              <p className="meta">{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="siteSection" aria-labelledby="current-coy-heading">
        <article className="card siteCurrentCoy">
          <div>
            <p className="pageEyebrow">Latest edition</p>
            <h2 id="current-coy-heading">{COY_CURRENT.title}</h2>
            <p className="meta">{COY_CURRENT.note}</p>
          </div>
          <div className="siteCtaActions">
            {COY_SITE_LINKS.map((link) => (
              <a
                key={link.href}
                className="btn btn-secondary btn-sm"
                href={link.href}
                target="_blank"
                rel="noreferrer noopener"
              >
                {link.label}
                <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden />
              </a>
            ))}
          </div>
        </article>
      </section>

      <section className="siteSection" aria-labelledby="upcoming-heading">
        <h2 id="upcoming-heading">Listed in the Hub</h2>
        <p className="siteSectionLead">
          Conferences of Youth currently listed by the constituency. Dates and
          registration details are confirmed by each organising team.
        </p>
        <Async
          query={query}
          empty={(data) =>
            data.items.length === 0 ? (
              <Empty
                icon={CalendarDays}
                title="No COYs listed yet"
                body="Conferences for this cycle are announced as teams are endorsed."
              />
            ) : null
          }
        >
          {(data) => {
            const global = data.items.filter((c) => c.type === 'coy')
            const regional = data.items.filter((c) => c.type !== 'coy')
            return (
              <div className="stack">
                {global.length > 0 && (
                  <ul className="card siteCoyList">
                    {global.map((coy) => (
                      <CoyRow key={coy.slug} coy={coy} />
                    ))}
                  </ul>
                )}
                {regional.length > 0 && (
                  <ul className="card siteCoyList">
                    {regional.map((coy) => (
                      <CoyRow key={coy.slug} coy={coy} />
                    ))}
                  </ul>
                )}
                <p className="metaMuted">
                  Members can follow dates, registration links, and statuses in
                  the{' '}
                  <A href="/coys" className="inlineLink">
                    Hub COY tracker
                  </A>
                  .
                </p>
              </div>
            )
          }}
        </Async>
      </section>

      <section className="siteCtaBand card">
        <CalendarDays size={24} strokeWidth={1.75} aria-hidden />
        <div>
          <h2>Be part of the next COY</h2>
          <p className="meta">
            Every COY is run by volunteer teams — coordinators, delegates, and
            organisers from around the world. Join the Hub to find your regional
            team and take part.
          </p>
        </div>
        <A className="btn btn-primary" href="/join">
          Join the YOUNGO Hub
          <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
        </A>
      </section>
    </div>
  )
}
