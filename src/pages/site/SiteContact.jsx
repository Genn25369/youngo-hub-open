import {
  TbArrowUpRight as ArrowUpRight,
  TbAt as AtSign,
  TbHeartHandshake as HeartHandshake,
  TbLifebuoy as LifeBuoy,
  TbSitemap as Network,
  TbUsers as Users,
} from 'react-icons/tb'
import { A, Button } from '../../components/ui.jsx'
import { usePublicPage } from '../../lib/publicPages.js'
import {
  PublicPageState,
  PublicPageCredits,
} from '../../components/PublicPageState.jsx'
import { DestinationIcon } from '../../components/DestinationLink.jsx'
import { PartnerEnquiry } from '../../features/platform/PublicPlatform.tsx'
import { publishedLinks } from '../../content/connect.js'

export function SiteContact() {
  const query = usePublicPage('contact')
  const socials = publishedLinks()
  return (
    <div className="siteMain">
      <Button disabled={query.loading} onClick={query.retry}>
        Refresh page
      </Button>
      <PublicPageState query={query}>
        {(document) => (
          <>
            <header className="sitePageHeader">
              <p className="pageEyebrow">Where to write</p>
              <h1>{document.title}</h1>
              <p className="sitePageLead">{document.intro}</p>
            </header>

            <section className="siteSection" aria-labelledby="routes-heading">
              <h2 id="routes-heading">Contact routes</h2>
              <div className="cardGrid">
                {document.sections.map(
                  ({ id, title, body, linkLabel, linkUrl }) => {
                    const Icon =
                      {
                        membership: Users,
                        groups: Network,
                        official: AtSign,
                        support: LifeBuoy,
                      }[id] || Network
                    return (
                      <article key={title} className="card siteContactCard">
                        <span className="iconTile" aria-hidden>
                          <Icon size={20} strokeWidth={1.75} />
                        </span>
                        <div>
                          <h3>{title}</h3>
                          <p className="meta">{body}</p>
                          {linkUrl?.startsWith('/') ? (
                            <A className="siteContactLink" href={linkUrl}>
                              {linkLabel}
                              <ArrowUpRight
                                size={15}
                                strokeWidth={1.75}
                                aria-hidden
                              />
                            </A>
                          ) : linkUrl ? (
                            <a
                              className="siteContactLink"
                              href={linkUrl}
                              target="_blank"
                              rel="noreferrer noopener"
                            >
                              {linkLabel}
                              <ArrowUpRight
                                size={15}
                                strokeWidth={1.75}
                                aria-hidden
                              />
                            </a>
                          ) : null}
                        </div>
                      </article>
                    )
                  },
                )}
              </div>
            </section>
            <PublicPageCredits document={document} />
          </>
        )}
      </PublicPageState>

      <section className="siteSection">
        <h2>Partnership enquiries</h2>
        <p className="siteSectionLead">
          Tell us about your organisation and proposed collaboration. The
          responsible team will review your enquiry.
        </p>
        <PartnerEnquiry />
      </section>

      {socials.length > 0 && (
        <section className="siteSection" aria-labelledby="socials-heading">
          <h2 id="socials-heading">Follow the constituency</h2>
          <p className="siteSectionLead">
            Announcements, calls, and opportunities are published on YOUNGO’s
            official channels.
          </p>
          <ul className="siteSocialList" aria-label="Official YOUNGO channels">
            {socials.map((link) => (
              <li key={link.key}>
                <a href={link.url} target="_blank" rel="noreferrer noopener">
                  <DestinationIcon url={link.url} size={16} />
                  {link.label}
                  <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card cardTight siteContactNote">
        <HeartHandshake size={20} strokeWidth={1.75} aria-hidden />
        <p className="meta">
          YOUNGO is run by volunteers, for its members. Please expect a little
          patience with replies around COP and school exam seasons — and
          kindness with the people answering.
        </p>
      </section>
    </div>
  )
}
