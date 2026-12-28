import {
  TbArrowUpRight as ArrowUpRight,
  TbCalendar as CalendarDays,
  TbMapPin as MapPin,
  TbMail as Mail,
  TbFlag as Flag,
} from 'react-icons/tb'
import {
  COY21,
  COY_ABOUT,
  COY_CONTACTS,
  COY_GET_INVOLVED,
  COY_SITE,
} from '../content/coyAbout.js'

/** What COY is: the lead, two paragraphs, and the five things it does. */
export function CoyAbout() {
  return (
    <section className="coyAbout" aria-labelledby="coy-about-title">
      <div className="card coyAboutCard">
        <h2 id="coy-about-title">About the Conference of Youth</h2>
        <p className="coyAboutLead">{COY_ABOUT.lead}</p>
        {COY_ABOUT.body.map((text) => (
          <p key={text} className="metaMuted coyAboutText">
            {text}
          </p>
        ))}
        <a
          className="btn btn-secondary btn-sm"
          href={COY_SITE}
          target="_blank"
          rel="noreferrer noopener"
        >
          climatecoy.com
          <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden />
        </a>
      </div>
      <ul className="coyPillars" aria-label="What COY offers">
        {COY_ABOUT.pillars.map((pillar) => (
          <li key={pillar.title} className="card cardTight coyPillar">
            <h3>{pillar.title}</h3>
            <p className="meta">{pillar.body}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * COY21 in Antalya. `embedded` is for the tracker page, which already shows
 * the title, dates and place in its own header.
 */
export function Coy21Card({ embedded = false }) {
  return (
    <section
      className="card coy21Card"
      aria-labelledby={embedded ? undefined : 'coy21-title'}
      aria-label={embedded ? 'About COY21' : undefined}
    >
      {!embedded && (
        <>
          <div className="coy21Head">
            <div>
              <p className="pageEyebrow">{COY21.edition}</p>
              <h2 id="coy21-title">{COY21.title}</h2>
            </div>
            <span className="chip chip-neutral">Concluded</span>
          </div>
          <ul className="coy21Facts">
            <li>
              <CalendarDays size={17} strokeWidth={1.75} aria-hidden />
              <span>{COY21.dates}</span>
            </li>
            <li>
              <MapPin size={17} strokeWidth={1.75} aria-hidden />
              <span>{COY21.place}</span>
            </li>
            <li>
              <Flag size={17} strokeWidth={1.75} aria-hidden />
              <span>{COY21.context}</span>
            </li>
          </ul>
        </>
      )}
      <p className="coy21Text">{COY21.theme}</p>
      <p className="metaMuted coy21Text">
        Focus areas: {COY21.focusAreas.join(', ')}.
      </p>

      <>
        <h3 className="coy21Sub">Objectives</h3>
        <ul className="coy21List">
          {COY21.objectives.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="metaMuted coy21Text">{COY21.inclusion}</p>

        <details className="coy21More">
          <summary>Co-hosts and organising team</summary>
          <h3 className="coy21Sub">Co-hosts</h3>
          <p className="metaMuted coy21Text">
            Youth-led organisations from Türkiye and Australia shaped COY21
            alongside YOUNGO.
          </p>
          {COY21.cohost.map((block) => (
            <div key={block.heading} className="coy21CohostBlock">
              <h4>{block.heading}</h4>
              <div className="coy21Cohosts">
                {block.groups.map((group) => (
                  <div key={group.label}>
                    <strong>{group.label}</strong>
                    <ul className="coy21List">
                      {group.names.map((name) => (
                        <li key={name}>{name}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          ))}

          <h3 className="coy21Sub">Organising team</h3>
          <dl className="coy21Team">
            {COY21.team.map((row) => (
              <div key={row.role}>
                <dt>{row.role}</dt>
                <dd>{row.names.join(' · ')}</dd>
              </div>
            ))}
          </dl>
        </details>
      </>

      <p className="coy21Text">
        <strong>Contact: </strong>
        {COY_CONTACTS.map((contact, index) => (
          <span key={contact.email}>
            {index > 0 && ' · '}
            {contact.label}{' '}
            <a href={`mailto:${contact.email}`}>{contact.email}</a>
          </span>
        ))}
      </p>
      <p className="metaMuted coy21Text">{COY21.status}</p>
      {!embedded && (
        <div className="detailActions">
          <a
            className="btn btn-secondary btn-sm"
            href={COY21.archiveUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            COY21 on climatecoy.com
            <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden />
          </a>
        </div>
      )}
    </section>
  )
}

/** The five ways to take part, with the role inbox for each. */
export function CoyGetInvolved() {
  return (
    <section aria-labelledby="coy-involved-title" className="coyInvolved">
      <h2 id="coy-involved-title" className="srOnly">
        Get involved with COY
      </h2>
      <div className="cardGrid coyInvolvedGrid">
        {COY_GET_INVOLVED.map((path) => (
          <article key={path.title} className="card cardTight coyInvolvedCard">
            <h3>{path.title}</h3>
            <p className="meta">{path.who}</p>
            <p className="metaMuted">{path.note}</p>
            <a className="coyInvolvedMail" href={`mailto:${path.email}`}>
              <Mail size={15} strokeWidth={1.75} aria-hidden />
              {path.email}
            </a>
          </article>
        ))}
      </div>
    </section>
  )
}
