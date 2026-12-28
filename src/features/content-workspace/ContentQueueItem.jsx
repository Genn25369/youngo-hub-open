import {
  TbBook2 as BookOpen,
  TbCalendar as CalendarDays,
  TbEye as Eye,
  TbSend as Send,
  TbSpeakerphone as Megaphone,
} from 'react-icons/tb'
import { linkTextToPlain } from '../../../shared/linkText.js'
import { PublicPagePreview } from '../../components/PublicPageEditor.jsx'
import { Button } from '../../components/ui.jsx'
import { fmtDual } from '../../lib/time.js'
import { KIND_LABELS, REVIEW_STATUS } from './contentForms.js'

function KindIcon({ kind }) {
  if (kind === 'event') return <CalendarDays size={18} aria-hidden />
  if (kind === 'resource') return <BookOpen size={18} aria-hidden />
  return <Megaphone size={18} aria-hidden />
}

function ReviewStatus({ status }) {
  const [tone, label] = REVIEW_STATUS[status] || [
    'chip-neutral',
    String(status || '').replaceAll('_', ' '),
  ]
  return (
    <span className={`chip ${tone}`}>
      <span className="cdot" aria-hidden />
      {label}
    </span>
  )
}

/**
 * One draft in the review queue. "Review"/"Open" opens the item with its
 * member preview, changes and review actions. Buttons point at the title with
 * aria-describedby, so a screen reader says which draft each one acts on.
 */
export function ContentQueueItem({
  item,
  own,
  editable,
  submittable,
  reviewable,
  publishable,
  busy,
  onOpen,
  onEdit,
  onRequestReview,
}) {
  const titleId = `content-${item.id}-title`
  const excerpt = linkTextToPlain(
    String(
      item.payload.intro || item.payload.body || item.payload.description || '',
    ),
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180)
  const action = { disabled: busy, 'aria-describedby': titleId }
  return (
    <article
      className="card cardTight contentQueueItem"
      aria-labelledby={titleId}
    >
      <div className="contentQueueCopy">
        <div className="rowGap">
          <KindIcon kind={item.contentType} />
          <button
            type="button"
            className="contentQueueTitle"
            id={titleId}
            onClick={onOpen}
            disabled={busy}
          >
            {item.payload.title}
          </button>
          <ReviewStatus status={item.status} />
        </div>
        <p className="meta">
          {KIND_LABELS[item.contentType] || item.contentType} ·{' '}
          <span className="mono">{item.contentKey}</span> · by{' '}
          {own
            ? 'you'
            : item.creatorName || item.creatorEmail || 'another editor'}
          {item.updatedAt && (
            <>
              {' '}
              · updated{' '}
              <time dateTime={item.updatedAt}>{fmtDual(item.updatedAt)}</time>
            </>
          )}
        </p>
        {item.reviewNote && (
          <p className="contentReviewNote">Review note: {item.reviewNote}</p>
        )}
        {item.contentType === 'page' ? (
          <PublicPagePreview payload={item.payload} />
        ) : (
          excerpt && <p className="contentQueueExcerpt">{excerpt}</p>
        )}
      </div>
      <div className="rowGap contentQueueActions">
        <Button
          sm
          variant={reviewable || publishable ? 'primary' : 'secondary'}
          {...action}
          onClick={onOpen}
        >
          <Eye size={15} aria-hidden />
          {reviewable ? 'Review' : publishable ? 'Review and publish' : 'Open'}
        </Button>
        {editable && item.contentType !== 'resource' && (
          <Button sm variant="ghost" {...action} onClick={onEdit}>
            Edit
          </Button>
        )}
        {submittable && (
          <Button sm variant="secondary" {...action} onClick={onRequestReview}>
            <Send size={15} aria-hidden />
            Send for review
          </Button>
        )}
      </div>
    </article>
  )
}
