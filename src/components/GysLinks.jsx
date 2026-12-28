import { ExternalResourceRow } from './DestinationLink.jsx'
import { FeedbackHeading } from './FeedbackButton.jsx'

// One list of GYS links. The data lives in src/content/gysLinks.js.
export function GysLinks({
  links,
  title,
  lead,
  headingId = 'gys-links-title',
}) {
  if (!links.length) return null
  return (
    <section className="card gysLinks" aria-labelledby={headingId}>
      <FeedbackHeading
        id={headingId}
        className="gysLinksTitle"
        title={typeof title === 'string' ? title : 'GYS links'}
      >
        {title}
      </FeedbackHeading>
      {lead ? <p className="meta">{lead}</p> : null}
      <div className="gysLinksList">
        {links.map((link) => (
          <ExternalResourceRow
            key={link.id}
            href={link.href}
            label={link.label}
            meta={link.meta}
          />
        ))}
      </div>
    </section>
  )
}
