import { useId, useState } from 'react'
import {
  TbCircleCheck as CheckCircle2,
  TbEdit as Edit,
  TbSend as Send,
  TbUpload as Upload,
} from 'react-icons/tb'
import { SidePanel } from '../../components/SidePanel.tsx'
import { Button, ErrorCard, FilterPill } from '../../components/ui.jsx'
import { fmtDual } from '../../lib/time.js'
import { fieldChanges, livePayloadFor } from './contentDiff.js'
import { KIND_LABELS, REVIEW_STATUS } from './contentForms.js'
import { MemberPreview } from './MemberPreview.jsx'

function StatusChip({ status }) {
  const [tone, label] = REVIEW_STATUS[status] || ['chip-neutral', status]
  return (
    <span className={`chip ${tone}`}>
      <span className="cdot" aria-hidden />
      {label}
    </span>
  )
}

export function ChangesView({ item, data }) {
  const live = livePayloadFor(item, data)
  if (!live)
    return (
      <p className="meta">
        This is new: nothing with this slug is live yet, so everything in the
        preview is new to members.
      </p>
    )
  const changes = fieldChanges(live, item.payload)
  if (!changes.length)
    return <p className="meta">No differences from the live version.</p>
  return (
    <div className="contentDiff">
      <p className="metaMuted">
        Compared with what members see now.{' '}
        <span className="diffDel">Removed text</span> ·{' '}
        <span className="diffAdd">added text</span>
      </p>
      {changes.map((change) => (
        <section key={change.key} className="contentDiffField">
          <h4>{change.label}</h4>
          <p className="contentDiffText">
            {change.parts.map((part, index) =>
              part.op === 'same' ? (
                <span key={index}>{part.text}</span>
              ) : part.op === 'add' ? (
                <ins key={index} className="diffAdd">
                  {part.text}
                </ins>
              ) : (
                <del key={index} className="diffDel">
                  {part.text}
                </del>
              ),
            )}
          </p>
        </section>
      ))}
    </div>
  )
}

/**
 * One queue item opened for reading, reviewing and publishing: the member
 * view, what changed against the live version, and the actions this person
 * may take. Approval rules are unchanged and enforced by the API: authors
 * cannot approve or publish their own work.
 */
export function ContentReviewPanel({
  item,
  data,
  actions,
  busy,
  error,
  notice,
  onClose,
  onEdit,
  onSubmit,
  onApprove,
  onSendBack,
  onReject,
  onPublish,
}) {
  const [tab, setTab] = useState('preview')
  const [note, setNote] = useState('')
  const [notify, setNotify] = useState(true)
  const noteId = useId()
  const notifyId = useId()
  const { own, editable, submittable, reviewable, publishable } = actions
  const canPublishNow = reviewable && data.permissions.canPublish
  const showNotify =
    item.contentType === 'announcement' && (publishable || canPublishNow)
  const noteOk = note.trim().length >= 3

  return (
    <SidePanel
      title={item.payload.title || item.contentKey}
      onClose={onClose}
      className="contentReviewPanel"
    >
      <div className="stack">
        <div className="rowGap">
          <StatusChip status={item.status} />
          <span className="meta">
            {KIND_LABELS[item.contentType] || item.contentType} ·{' '}
            <span className="mono">{item.contentKey}</span> · by{' '}
            {own ? 'you' : item.creatorName || 'another editor'}
            {item.updatedAt && (
              <>
                {' '}
                · updated{' '}
                <time dateTime={item.updatedAt}>{fmtDual(item.updatedAt)}</time>
              </>
            )}
          </span>
        </div>
        {item.reviewNote && (
          <p className="contentReviewNote">
            Review note{item.reviewerName ? ` from ${item.reviewerName}` : ''}:{' '}
            {item.reviewNote}
          </p>
        )}
        {notice && (
          <p className="contentNotice" role="status">
            {notice}
          </p>
        )}
        {error && <ErrorCard message={error} />}

        <div className="pillRow" role="group" aria-label="Review view">
          <FilterPill
            active={tab === 'preview'}
            onClick={() => setTab('preview')}
          >
            As members see it
          </FilterPill>
          <FilterPill
            active={tab === 'changes'}
            onClick={() => setTab('changes')}
          >
            What changed
          </FilterPill>
        </div>
        {tab === 'preview' ? (
          <MemberPreview
            contentType={item.contentType}
            payload={item.payload}
            groups={data.groups}
          />
        ) : (
          <ChangesView item={item} data={data} />
        )}

        <div className="contentReviewActions stack">
          {(editable || submittable) && (
            <div className="rowGap">
              {editable && item.contentType !== 'resource' && (
                <Button disabled={busy} onClick={onEdit}>
                  <Edit size={15} aria-hidden />
                  Edit
                </Button>
              )}
              {submittable && (
                <Button variant="primary" disabled={busy} onClick={onSubmit}>
                  <Send size={15} aria-hidden />
                  Send for review
                </Button>
              )}
              {item.status === 'in_review' && own && (
                <p className="metaMuted">
                  Edits keep it in review; reviewers see the new version.
                </p>
              )}
            </div>
          )}
          {own && ['in_review', 'approved'].includes(item.status) && (
            <p className="metaMuted">
              Another reviewer or publisher approves and publishes your own
              drafts.
            </p>
          )}

          {showNotify && (
            <label className="contentCheck" htmlFor={notifyId}>
              <input
                id={notifyId}
                type="checkbox"
                checked={notify}
                onChange={(event) => setNotify(event.target.checked)}
              />
              Notify members when this is published (in-app notice, plus push or
              email for members whose settings allow it). Untick to publish
              quietly.
            </label>
          )}

          {reviewable && (
            <div className="rowGap">
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => onApprove({ publish: false })}
              >
                <CheckCircle2 size={15} aria-hidden />
                Approve
              </Button>
              {canPublishNow && (
                <Button
                  disabled={busy}
                  onClick={() => onApprove({ publish: true, notify })}
                >
                  <Upload size={15} aria-hidden />
                  {item.contentType === 'announcement'
                    ? notify
                      ? 'Approve and publish (notify)'
                      : 'Approve and publish quietly'
                    : 'Approve and publish'}
                </Button>
              )}
            </div>
          )}
          {publishable && (
            <div className="rowGap">
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => onPublish({ notify })}
              >
                <Upload size={15} aria-hidden />
                {item.contentType === 'announcement'
                  ? notify
                    ? 'Publish and notify members'
                    : 'Publish quietly'
                  : 'Publish'}
              </Button>
            </div>
          )}
          {reviewable && (
            <div className="field">
              <label htmlFor={noteId}>Note to the author</label>
              <textarea
                id={noteId}
                className="input textarea"
                rows="3"
                maxLength={2000}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="What should change? Needed to send back or reject."
              />
              <div className="rowGap">
                <Button
                  disabled={busy || !noteOk}
                  onClick={() => onSendBack(note.trim())}
                >
                  Send back with note
                </Button>
                <Button
                  variant="ghost"
                  disabled={busy || !noteOk}
                  onClick={() => onReject(note.trim())}
                >
                  Reject
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </SidePanel>
  )
}
