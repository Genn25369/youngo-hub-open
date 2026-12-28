import { useState } from 'react'
import { TbInbox as Inbox } from 'react-icons/tb'
import { formatDateTime } from '../lib/dateTime.js'
import { apiPatch, useApi } from '../lib/api.js'
import {
  NGO_REQUEST_STATUS_LABELS,
  ngoRequestKindLabel,
} from '../../shared/ngoRequests.js'
import { Async, Button, Empty, ErrorCard, Section } from './ui.jsx'

const WAITING = ['open', 'in_progress']

function RequestCard({ item, onSaved }) {
  const [note, setNote] = useState(item.staffNote)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const titleId = `request-${item.id}`

  const answer = async (status) => {
    setBusy(status)
    setError('')
    try {
      await apiPatch(`/member/staff/ngo-requests/${item.id}`, { status, note })
      onSaved()
    } catch (thrown) {
      setError(thrown.message)
    } finally {
      setBusy('')
    }
  }

  const actions = WAITING.includes(item.status)
    ? [
        [
          'in_progress',
          item.status === 'open' ? 'Start work' : 'Save reply',
          'secondary',
        ],
        ['done', 'Mark done', 'primary'],
        ['declined', 'Decline', 'ghost'],
      ]
    : [['open', 'Reopen', 'ghost']]

  return (
    <article className="card stackSm" aria-labelledby={titleId}>
      <div className="rowGap" style={{ flexWrap: 'wrap' }}>
        <span className="chip chip-info">{ngoRequestKindLabel(item.kind)}</span>
        <span className="chip chip-neutral">
          {NGO_REQUEST_STATUS_LABELS[item.status] || item.status}
        </span>
      </div>
      <h3 id={titleId}>{item.title}</h3>
      <p className="meta">
        {item.organizationName} · sent {formatDateTime(item.submittedAt)}
        {item.deadlineAt
          ? ` · needed by ${formatDateTime(item.deadlineAt)}`
          : ''}
      </p>
      {item.body && <p style={{ whiteSpace: 'pre-line' }}>{item.body}</p>}
      <label className="field">
        <span>Reply to the organisation (required to decline)</span>
        <textarea
          className="input textarea"
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      {error && <ErrorCard message={error} />}
      <div className="rowGap" style={{ flexWrap: 'wrap' }}>
        {actions.map(([status, label, variant]) => (
          <Button
            key={status}
            sm
            variant={variant}
            disabled={Boolean(busy)}
            aria-describedby={titleId}
            onClick={() => answer(status)}
          >
            {busy === status ? 'Saving…' : label}
          </Button>
        ))}
      </div>
    </article>
  )
}

export function NgoRequestInbox() {
  const query = useApi('/member/staff/ngo-requests')
  const view = query.data ? { ...query, loading: false } : query
  return (
    <Async query={view} skeletons={2}>
      {({ items }) => {
        const waiting = items.filter((item) => WAITING.includes(item.status))
        const closed = items.filter((item) => !WAITING.includes(item.status))
        const cards = (list) => (
          <div className="stack">
            {list.map((item) => (
              <RequestCard
                key={`${item.id}:${item.updatedAt}`}
                item={item}
                onSaved={query.retry}
              />
            ))}
          </div>
        )
        return (
          <>
            <Section label={`Waiting for an answer (${waiting.length})`}>
              {waiting.length ? (
                cards(waiting)
              ) : (
                <Empty
                  icon={Inbox}
                  title="No requests waiting"
                  body="Endorsement, submission, badge and representation requests from organisations appear here."
                />
              )}
            </Section>
            {closed.length > 0 && (
              <Section label={`Answered (${closed.length})`}>
                {cards(closed)}
              </Section>
            )}
          </>
        )
      }}
    </Async>
  )
}
