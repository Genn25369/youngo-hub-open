import { Button } from '../../components/ui.jsx'
import { IDENTITY_LABELS } from './labels.js'

/**
 * Appeal evidence and the grant/uphold decision for one rejected applicant.
 * `nameId` is the id of the element carrying the applicant's name, so the
 * decision buttons keep their short names but read out whose appeal they act on.
 */
export function AppealPanel({ item, busy, onReview, nameId }) {
  const appeal = item.appeal
  if (!appeal) return null
  const open = appeal.status === 'submitted'
  const proofHref = `/api/member/team/membership/appeals/${appeal.id}/proof`
  const image = String(appeal.proofContentType || '').startsWith('image/')
  return (
    <div
      className="membershipAppealPanel"
      role="group"
      aria-label={`Appeal by ${item.name}`}
    >
      <div className="rowGap">
        <span
          className={`chip ${open ? 'chip-warn' : appeal.status === 'granted' ? 'chip-info' : 'chip-danger'}`}
        >
          Appeal {appeal.status}
        </span>
        <span className="chip chip-neutral">
          {IDENTITY_LABELS[appeal.identityKind] || appeal.identityKind}
        </span>
      </div>
      {appeal.statement && <p className="meta">{appeal.statement}</p>}
      {image ? (
        <img
          className="membershipProofImage"
          src={proofHref}
          alt={`Identity proof submitted by ${item.name} with this appeal`}
          loading="lazy"
        />
      ) : (
        <a
          className="membershipSocialLink"
          href={proofHref}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open identity document ({appeal.proofContentType})
          <span className="srOnly"> (opens in a new tab)</span>
        </a>
      )}
      {open && (
        <div className="rowGap">
          <Button
            sm
            variant="primary"
            disabled={busy}
            aria-describedby={nameId}
            onClick={() => onReview(item, 'grant')}
          >
            Grant appeal
          </Button>
          <Button
            sm
            variant="danger"
            disabled={busy}
            aria-describedby={nameId}
            onClick={() => onReview(item, 'uphold')}
          >
            Uphold rejection
          </Button>
        </div>
      )}
      {appeal.reviewerNote && (
        <p className="metaMuted">Review note: {appeal.reviewerNote}</p>
      )}
    </div>
  )
}
