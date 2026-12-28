import { Section } from './ui.jsx'
import { AGRICULTURE_SITE as site } from '../content/agricultureSite.js'

function Out({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  )
}

export function AgricultureGroupPanel() {
  return (
    <div className="agriPack">
      <details className="groupArchive">
        <summary>Working group</summary>
        <Section label="Working group">
          <div
            className="agriStats"
            aria-label="Figures the working group publishes"
          >
            {site.stats.map((stat) => (
              <p className="agriStat" key={stat.value}>
                <strong>{stat.value}</strong>
                <span>{stat.label}</span>
              </p>
            ))}
          </div>
          <p className="meta agriSource">{site.statsSource}</p>
          {site.about.map((paragraph) => (
            <p className="meta mandatePara" key={paragraph}>
              {paragraph}
            </p>
          ))}
          <p className="meta mandatePara">{site.vision}</p>
          <ul className="agriPillars">
            {site.pillars.map((pillar) => (
              <li key={pillar.label}>
                <strong>{pillar.label}</strong>
                <span>{pillar.text}</span>
              </li>
            ))}
          </ul>
        </Section>
      </details>

      <details className="groupArchive">
        <summary>Academy 2026</summary>
        <Section label="Academy 2026">
          <div className="agriAcademyHead">
            <img src={site.logo} alt="Food & Agriculture Academy" />
            <div>
              <h3>{site.academy.title}</h3>
              <p className="meta">{site.academy.summary}</p>
            </div>
          </div>
          <ol className="agriSessions">
            {site.sessions.map((session) => (
              <li key={session.id}>
                <img src={session.poster} alt={session.posterAlt} />
                <div>
                  <h3>{session.title}</h3>
                  <p className="meta">{session.speakers}</p>
                  <p className="metaMuted mono">{session.when}</p>
                  {session.recordingUrl ? (
                    <Out href={session.recordingUrl}>Watch recording</Out>
                  ) : null}
                  {session.registerUrl ? (
                    <Out href={session.registerUrl}>Register on Zoom</Out>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
          <p className="meta">
            <Out href={site.youtubeUrl}>All Academy recordings on YouTube</Out>
          </p>
        </Section>
      </details>

      <details className="groupArchive">
        <summary>Publications</summary>
        <Section label="Publications">
          <ul className="agriLibrary">
            {site.publications.map((paper) => (
              <li key={paper.slug}>
                <Out href={paper.url}>
                  <img src={paper.cover} alt={paper.coverAlt} />
                  <strong>{paper.label}</strong>
                  <span>{paper.description}</span>
                </Out>
              </li>
            ))}
          </ul>
        </Section>
      </details>

      <details className="groupArchive">
        <summary>Youth project map</summary>
        <Section label="Youth project map">
          <p className="meta mandatePara">{site.mapNote}</p>
          <p className="meta">
            <Out href={site.mapUrl}>Open the youth project map</Out>
            {' · '}
            <Out href="https://unfccc.int/documents/655286">
              UNFCCC document 655286
            </Out>
          </p>
        </Section>
      </details>

      <details className="groupArchive">
        <summary>In the field</summary>
        <Section label="In the field">
          <ul className="agriGallery">
            {site.gallery.map((photo) => (
              <li key={photo.src}>
                <img src={photo.src} alt={photo.alt} />
              </li>
            ))}
          </ul>
          <p className="meta agriSource">
            Text, photographs, session recordings, and document links archived
            from youngoagrifood.com on 4 October 2026. The working group site
            remains the place that page is edited.
          </p>
        </Section>
      </details>
    </div>
  )
}
