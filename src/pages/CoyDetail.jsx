import { useApi } from '../lib/api.js'
import {
  A,
  Async,
  BackLink,
  LifecycleTiming,
  StatusChip,
  PageHeader,
  Section,
} from '../components/ui.jsx'
import { fmtDateRange } from '../lib/time.js'
import {
  coyApplicationsAreOpen,
  coyDisplayStatus,
} from '../../shared/coyStatus.js'
import { DestinationIcon } from '../components/DestinationLink.jsx'
import { Coy21Card } from '../components/CoyAbout.jsx'
import { CoyOrganizerTools } from '../components/CoyOrganizerTools.jsx'
import { CoyNotices } from '../components/CoyNotices.jsx'
import {
  TbBell as Bell,
  TbBuilding as Building2,
  TbCalendar as CalendarDays,
  TbMapPin as MapPin,
} from 'react-icons/tb'

const REGION_LABEL = {
  africa: 'Africa',
  apac: 'Asia-Pacific',
  eca: 'ECA',
  lac: 'LAC',
  mena: 'MENA',
  noram: 'North America',
  weog: 'WEOG',
}
function ordinal(n) {
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`
}
const CTA = { registration_open: 'Register', applications_open: 'Apply' }

export function CoyDetail({ slug }) {
  const query = useApi(`/coys/${slug}`)
  return (
    <div className="detailPage">
      <BackLink href="/coys">COY tracker</BackLink>
      <Async query={query}>
        {(coy) => {
          const place = [coy.city, coy.country].filter(Boolean).join(', ')
          const mapQuery = encodeURIComponent(place || coy.country || coy.title)
          const status = coyDisplayStatus(coy)
          const links = [
            coy.websiteUrl
              ? {
                  href: coy.websiteUrl,
                  label:
                    coy.slug === 'coy21'
                      ? 'COY21 on climatecoy.com'
                      : 'Website',
                }
              : null,
            coy.instagramUrl
              ? { href: coy.instagramUrl, label: 'Instagram' }
              : null,
            coy.statementUrl
              ? { href: coy.statementUrl, label: 'Youth statement' }
              : null,
          ].filter(Boolean)
          const applicationsOpen = coyApplicationsAreOpen(coy)
          const cta = CTA[status]
          const hasActions = Boolean((cta && coy.registerUrl) || place)
          return (
            <>
              <div className="coyDetailHeader">
                <div className="coyDetailTitle">
                  {coy.logo && (
                    <img
                      className="coyDetailLogo"
                      src={coy.logo}
                      alt={coy.logoAlt || `${coy.title} logo`}
                      height={64}
                      decoding="async"
                    />
                  )}
                  <PageHeader
                    title={coy.title}
                    description={
                      coy.type === 'coy'
                        ? coy.edition
                          ? `${ordinal(coy.edition)} Global Conference of Children and Youth`
                          : 'Global Conference of Youth'
                        : REGION_LABEL[coy.region] ||
                          coy.region ||
                          'Conference of Youth'
                    }
                  />
                </div>

                <section
                  className="card detailSummary coyDetailOverview"
                  aria-label="Conference details"
                >
                  <div className="coyDetailFacts">
                    <div className="coyDetailFact">
                      <span className="coyDetailFactIcon" aria-hidden>
                        <MapPin size={18} strokeWidth={1.75} />
                      </span>
                      <div>
                        <span className="detailMetaLabel">Location</span>
                        <strong>{place || 'To be announced'}</strong>
                      </div>
                    </div>
                    <div className="coyDetailFact">
                      <span className="coyDetailFactIcon" aria-hidden>
                        <CalendarDays size={18} strokeWidth={1.75} />
                      </span>
                      <div>
                        <span className="detailMetaLabel">Dates</span>
                        <strong className="mono">
                          {fmtDateRange(coy.startsOn, coy.endsOn, coy.datesTbc)}
                        </strong>
                      </div>
                    </div>
                    <div className="coyDetailFact coyDetailStatus">
                      <span className="detailMetaLabel">Status</span>
                      <StatusChip status={status} />
                    </div>
                  </div>
                  {coy.applicationsCloseAt && (
                    <LifecycleTiming
                      iso={coy.applicationsCloseAt}
                      label={
                        applicationsOpen
                          ? 'Applications close'
                          : 'Applications closed'
                      }
                      relation={applicationsOpen ? 'until' : 'closed'}
                      showCountdown={applicationsOpen}
                    />
                  )}

                  {hasActions && (
                    <div className="detailActions groupOverviewActions">
                      {cta && coy.registerUrl && (
                        <a
                          className="btn btn-primary"
                          href={coy.registerUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <DestinationIcon url={coy.registerUrl} size={18} />
                          {cta}
                        </a>
                      )}
                      {place && (
                        <a
                          className="btn btn-secondary"
                          href={`https://www.openstreetmap.org/search?query=${mapQuery}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <DestinationIcon
                            url={`https://www.openstreetmap.org/search?query=${mapQuery}`}
                            size={18}
                          />
                          View on map
                        </a>
                      )}
                    </div>
                  )}
                </section>
              </div>

              {(coy.organizerName || coy.organizerOrg) && (
                <Section label="Organiser">
                  <div className="card coyOrganiserCard">
                    <span className="iconTile" aria-hidden>
                      <Building2 size={20} strokeWidth={1.75} />
                    </span>
                    <div className="coyOrganiserCopy">
                      {coy.organizerName && <h3>{coy.organizerName}</h3>}
                      {coy.organizerOrg && (
                        <p className="meta">{coy.organizerOrg}</p>
                      )}
                      {coy.organizerEmail && (
                        <p className="meta">
                          <a href={`mailto:${coy.organizerEmail}`}>
                            {coy.organizerEmail}
                          </a>
                        </p>
                      )}
                    </div>
                  </div>
                </Section>
              )}

              {links.length > 0 && (
                <Section label="Links">
                  <div className="detailActions">
                    {links.map((link) => (
                      <a
                        key={link.href}
                        className="btn btn-secondary"
                        href={link.href}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <DestinationIcon url={link.href} size={18} />
                        {link.label}
                      </a>
                    ))}
                  </div>
                </Section>
              )}

              {coy.slug === 'coy21' && (
                <>
                  <Section label="About COY21">
                    <Coy21Card embedded />
                  </Section>

                  <Section label="COY notices">
                    <CoyNotices />
                  </Section>

                  <Section label="Live Hub alerts">
                    <div className="card groupOverview">
                      <div className="groupOverviewCopy">
                        <h2>Get real-time COY updates</h2>
                        <p className="metaMuted detailHelp">
                          Install the app and allow banners so COY organisers
                          can reach you about notices and session changes.
                        </p>
                      </div>
                      <div className="detailActions groupOverviewActions">
                        <A href="/profile#alerts" className="btn btn-primary">
                          <Bell size={18} strokeWidth={1.75} aria-hidden />
                          Turn on alerts
                        </A>
                        <a
                          href="/guides/coy-notifications.html"
                          className="btn btn-secondary"
                        >
                          Watch how-to
                        </a>
                        <A href="/groups/coy" className="btn btn-ghost btn-sm">
                          Open COY section
                        </A>
                      </div>
                    </div>
                  </Section>

                  <CoyOrganizerTools />
                </>
              )}
            </>
          )
        }}
      </Async>
    </div>
  )
}
