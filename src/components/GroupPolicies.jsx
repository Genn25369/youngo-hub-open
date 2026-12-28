import { useApi } from '../lib/api.js'
import { A } from './ui.jsx'
import { ExternalResourceRow } from './DestinationLink.jsx'
import {
  TbArrowRight as ArrowRight,
  TbAlertTriangle as ReformIcon,
} from 'react-icons/tb'

// "Policies" section on each working group page. The list comes from the
// member API (signed-in members only), so nothing is bundled for visitors.
export function GroupPolicies({ slug }) {
  const query = useApi('/member/policies?group=' + encodeURIComponent(slug), [
    slug,
  ])
  const items = query.data?.items || []
  if (query.loading || query.error || !items.length) return null
  const headingId = 'group-policies-' + slug
  return (
    <div id="wg-policies" className="wgAnchorSection">
      <section
        className="section groupResourcesSection groupPoliciesSection"
        aria-labelledby={headingId}
      >
        <h2 className="groupLinksTitle" id={headingId}>
          Policies
        </h2>
        <div className="resourceList groupResourceList groupPolicyList">
          {items.map((item) => (
            <div className="groupPolicyItem" key={item.id}>
              <ExternalResourceRow
                href={item.href}
                label={item.title}
                meta={[item.status, item.issue].filter(Boolean).join(' · ')}
              />
              {item.underReform && (
                <span className="chip chip-warn policyReform">
                  <ReformIcon size={16} strokeWidth={2} aria-hidden />
                  Under reform
                </span>
              )}
            </div>
          ))}
        </div>
        <A className="inlineLink groupPoliciesAll" href="/policies">
          All YOUNGO policies &amp; guidelines
          <ArrowRight size={17} strokeWidth={1.75} aria-hidden />
        </A>
      </section>
    </div>
  )
}
