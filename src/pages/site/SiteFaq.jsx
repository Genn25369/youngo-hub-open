import { TbChevronDown as ChevronDown } from 'react-icons/tb'
import { A } from '../../components/ui.jsx'
import { Button } from '../../components/ui.jsx'
import { usePublicPage } from '../../lib/publicPages.js'
import {
  PublicPageState,
  PublicPageCredits,
} from '../../components/PublicPageState.jsx'

function FaqItem({ q, a, id, linkLabel, linkUrl }) {
  return (
    <li>
      <details className="siteFaqItem" id={id}>
        <summary>
          <span>{q}</span>
          <ChevronDown size={17} strokeWidth={1.75} aria-hidden />
        </summary>
        <p className="meta" style={{ whiteSpace: 'pre-wrap' }}>
          {a}
        </p>
        {linkUrl?.startsWith('/') ? (
          <A href={linkUrl} className="inlineLink">
            {linkLabel}
          </A>
        ) : linkUrl ? (
          <a
            href={linkUrl}
            className="inlineLink"
            target="_blank"
            rel="noreferrer noopener"
          >
            {linkLabel}
          </a>
        ) : null}
      </details>
    </li>
  )
}

export function SiteFaq() {
  const query = usePublicPage('faq')
  return (
    <div className="siteMain">
      <Button disabled={query.loading} onClick={query.retry}>
        Refresh page
      </Button>
      <PublicPageState query={query}>
        {(document) => (
          <>
            <header className="sitePageHeader">
              <p className="pageEyebrow">Questions, answered</p>
              <h1>{document.title}</h1>
              <p className="sitePageLead">{document.intro}</p>
            </header>

            <ul className="siteFaqList">
              {document.sections.map((section) => (
                <FaqItem
                  key={section.id}
                  q={section.title}
                  a={section.body}
                  id={section.id}
                  linkLabel={section.linkLabel}
                  linkUrl={section.linkUrl}
                />
              ))}
            </ul>

            <p className="meta siteFaqMore">
              Still stuck? See the{' '}
              <A href="/about/contact" className="inlineLink">
                contact page
              </A>{' '}
              for where to direct your question, or{' '}
              <A href="/about" className="inlineLink">
                read the introduction
              </A>{' '}
              first.
            </p>
            <PublicPageCredits document={document} />
          </>
        )}
      </PublicPageState>
    </div>
  )
}
