import {
  TbAlertTriangle as Warning,
  TbInfoCircle as Info,
} from 'react-icons/tb'
import { formatDateOnly } from './labels.js'

function listed(organisation) {
  const details = [organisation.country, organisation.constituency]
    .filter((value) => value && value !== 'NONE')
    .join(', ')
  return details ? `${organisation.name} (${details})` : organisation.name
}

/** Plain wording for each result; `warn` marks a claim that needs a check. */
export function unfcccCheckCopy(check) {
  const match = check.organisation ? listed(check.organisation) : ''
  switch (check.verdict) {
    case 'claim_not_found':
      return {
        warn: true,
        title: 'Not on UNFCCC’s admitted list',
        body: 'This organisation says it is UNFCCC-admitted. Ask for proof before activating it: once active, members see the UNFCCC-admitted label.',
      }
    case 'claim_similar':
      return {
        warn: true,
        title: 'Check the UNFCCC claim',
        body: `This organisation says it is UNFCCC-admitted. The list has only a similar name: ${match}.`,
      }
    case 'claim_supported':
      return {
        warn: false,
        title: 'Found on UNFCCC’s admitted list',
        body: `Same ${check.matchedBy} as ${match}. Check that this account really belongs to it.`,
      }
    case 'listed_not_claimed':
      return {
        warn: false,
        title: 'May be UNFCCC-admitted',
        body: `It did not say so, but it has the same ${check.matchedBy} as ${match}.`,
      }
    case 'similar_not_claimed':
      return {
        warn: false,
        title: 'Not on UNFCCC’s admitted list',
        body: `It does not say it is admitted. The list has a similar name: ${match}.`,
      }
    default:
      return {
        warn: false,
        title: 'Not on UNFCCC’s admitted list',
        body: 'It does not say it is admitted, so there is no claim to check.',
      }
  }
}

/** What UNFCCC's public list says about an organisation under review. */
export function UnfcccListCheck({ check }) {
  if (!check) return null
  const { warn, title, body } = unfcccCheckCopy(check)
  const Icon = warn ? Warning : Info
  const updated = formatDateOnly(check.listUpdatedAt)
  return (
    <div className="unfcccCheck" data-warn={warn || undefined}>
      <Icon size={18} strokeWidth={1.75} aria-hidden />
      <div>
        <p className="unfcccCheckTitle">{title}</p>
        <p className="meta">{body}</p>
        <p className="metaMuted">
          {updated ? `List updated ${updated}.` : 'List date unknown.'}
          {check.listIsOld && ' This copy is old; check UNFCCC’s own list.'}
        </p>
      </div>
    </div>
  )
}
