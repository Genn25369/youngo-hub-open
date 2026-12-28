import {
  TbCompass as Compass,
  TbExternalLink as ExternalLink,
} from 'react-icons/tb'
import { A, Async, BackLink, Empty, PageHeader } from '../components/ui.jsx'
import {
  languageName,
  policyFlag,
  policyHref,
  policyStatus,
  policyTitle,
  readPolicyLanguage,
  usePolicyLibrary,
} from '../lib/policies.js'

function DocLink({ children, className = 'inlineLink', ...rest }) {
  return (
    <a
      className={className}
      target="_blank"
      rel="noopener noreferrer"
      {...rest}
    >
      {children}
    </a>
  )
}

function ReportIncident({ formHref, email }) {
  return (
    <section
      className="policyReport"
      aria-labelledby="policy-report-title"
      id="report"
    >
      <h2 id="policy-report-title">Report an incident</h2>
      <p>
        The Awareness Team handles reports. The form asks you to sign in to
        Google. You can write to the team by email instead.
      </p>
      <div className="policyActions">
        <DocLink className="btn btn-secondary" href={formHref}>
          Open the report form
          <ExternalLink className="btnExtCue" size={16} aria-hidden />
        </DocLink>
        <a className="inlineLink" href={`mailto:${email}`}>
          {email}
        </a>
      </div>
    </section>
  )
}

export function PolicyPage({ slug }) {
  const library = usePolicyLibrary()
  return (
    <div className="policyDetail">
      <BackLink href="/policies">all policies</BackLink>
      <Async query={library}>
        {(data) => <Policy library={data} id={slug} />}
      </Async>
    </div>
  )
}

function Policy({ library, id }) {
  const policy = library.items.find((item) => item.id === id)
  if (!policy)
    return (
      <>
        <PageHeader title="Policy not found" />
        <Empty
          icon={Compass}
          body="This policy may have been renamed or replaced."
          cta={
            <A className="btn btn-primary" href="/policies">
              See all policies
            </A>
          }
        />
      </>
    )

  const chosen = readPolicyLanguage()
  const available = policyHref(policy, chosen)
  const readIn = available ? chosen : 'EN'
  const flag = policyFlag(policy)
  const related = policy.related
    .map((other) => library.items.find((item) => item.id === other))
    .filter(Boolean)
  return (
    <>
      <PageHeader title={policyTitle(policy)} description={policy.summary}>
        <div className="policyActions">
          <DocLink
            className="btn btn-primary"
            href={policyHref(policy, readIn)}
            hrefLang={readIn.toLowerCase()}
          >
            {policy.format === 'image'
              ? 'Open the diagram'
              : 'Read the full document'}
            {readIn !== 'EN' && ` (${languageName(readIn)})`}
            <ExternalLink className="btnExtCue" size={16} aria-hidden />
          </DocLink>
          {flag && <span className="chip chip-warn">{flag}</span>}
        </div>
        {policy.documentNote && <p className="meta">{policy.documentNote}</p>}
        {!available && (
          <p className="meta">
            Not available in {languageName(chosen)} yet, so this opens in
            English.
          </p>
        )}
      </PageHeader>
      <div className="policyLayout">
        <div className="policyBody">
          <section>
            <h2>What it covers</h2>
            <ul className="policyCovers">
              {policy.covers.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
          {policy.steps && (
            <section>
              <h2>{policy.steps.title}</h2>
              <ol className="policySteps">
                {policy.steps.items.map(([label, detail]) => (
                  <li key={label}>
                    <strong>{label}</strong>
                    <span>{detail}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {policy.report && <ReportIncident {...library.incidentReport} />}
          {policy.privacy && (
            <section>
              <h2>Your data on the Hub</h2>
              <p>
                The{' '}
                <A href="/privacy" className="inlineLink">
                  privacy notice
                </A>{' '}
                lists what this platform collects and how to ask for a copy or
                deletion.
              </p>
            </section>
          )}
          <section>
            <h2>Read alongside</h2>
            <ul className="policyRelated">
              {related.map((other) => (
                <li key={other.id}>
                  <A className="inlineLink" href={`/policies/${other.id}`}>
                    {policyTitle(other)}
                  </A>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <aside className="card policyAside" aria-label="Document details">
          <section>
            <h2>About this document</h2>
            <dl>
              {policyStatus(policy).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section>
            <h2>Languages</h2>
            {policy.languages.length > 1 ? (
              <ul className="policyLanguages">
                {policy.languages.map(({ code, href }) => (
                  <li key={code}>
                    <DocLink
                      href={href}
                      hrefLang={code.toLowerCase()}
                      lang={code.toLowerCase()}
                    >
                      {languageName(code)}
                    </DocLink>
                  </li>
                ))}
              </ul>
            ) : (
              <p>English only</p>
            )}
            {policy.translationNote && (
              <p className="meta">{policy.translationNote}</p>
            )}
          </section>
          <section>
            <h2>Something out of date?</h2>
            <p>
              Any member can propose a change. Read{' '}
              <A className="inlineLink" href="/policies/reforms-sop">
                how reforms work
              </A>{' '}
              and check the{' '}
              <DocLink href={library.reformsTrackerHref}>
                reforms tracker
              </DocLink>{' '}
              first.
            </p>
          </section>
        </aside>
      </div>
    </>
  )
}
