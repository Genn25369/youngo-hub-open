import { useCallback, useEffect, useState } from 'react'
import {
  TbBrandWhatsapp as WhatsApp,
  TbCheck as Check,
  TbExternalLink as ExternalLink,
} from 'react-icons/tb'
import { apiGet, apiPublicGet, apiPost } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import { joinedLabel } from '../../shared/taskforceModel.js'

/**
 * Taskforces for a card, from the taskforce tables. Returns null data while
 * loading or when the card has no campaign, so callers fall back to the
 * card's own content.
 */
export function useCardTaskforces(cardSlug) {
  const { account } = useAccount()
  const signedIn = Boolean(account?.id)
  const [state, setState] = useState({ cards: null })
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    let alive = true
    const load = signedIn
      ? apiGet('/member/taskforces/cards')
      : apiPublicGet('/taskforces/cards')
    load
      .then((data) => alive && setState({ cards: data?.cards || {} }))
      .catch(() => alive && setState({ cards: {} }))
    return () => {
      alive = false
    }
  }, [signedIn, account?.id, nonce])
  const refresh = useCallback(() => setNonce((n) => n + 1), [])
  const card = cardSlug && state.cards ? state.cards[cardSlug] || null : null
  return { card, refresh }
}

/** Merge a card's content streams with the taskforce model (model wins). */
export function mergeStreams(streams, card) {
  if (!card?.taskforces?.length) return null
  const byStream = new Map(streams.map((s) => [s.id, s]))
  return card.taskforces.map((tf) => {
    const content = byStream.get(tf.streamId) || {}
    return {
      ...content,
      id: tf.streamId || tf.key,
      title: tf.title,
      summary: tf.description || content.summary,
      docs: tf.subItems?.length ? tf.subItems : content.docs,
      chat: tf.joinUrl
        ? { url: tf.joinUrl, label: tf.joinLabel || content.chat?.label }
        : content.chat,
      taskforce: tf,
    }
  })
}

function DocLinks({ docs }) {
  if (!docs?.length) return null
  return (
    <span className="reformDocs">
      {docs.map((doc) =>
        doc.url ? (
          <a
            key={`${doc.label}-${doc.url}`}
            className="extLink"
            href={doc.url}
            target="_blank"
            rel="noreferrer"
          >
            {doc.label}
            <ExternalLink size={13} strokeWidth={1.75} aria-hidden />
            <span className="srOnly"> (opens in a new tab)</span>
          </a>
        ) : (
          <span key={doc.label} className="plainItem">
            {doc.label}
          </span>
        ),
      )}
    </span>
  )
}

function JoinControl({ stream, signedIn, onChange }) {
  const tf = stream.taskforce
  const url = stream.chat?.url
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!url) return null
  const closed = tf?.status === 'closed'

  async function record(action, body) {
    setBusy(true)
    setError('')
    try {
      const result = await apiPost(
        `/member/taskforces/${encodeURIComponent(tf.key)}/${action}`,
        body,
      )
      onChange?.(tf.key, result)
    } catch (e) {
      setError(e.message || 'Could not save.')
    } finally {
      setBusy(false)
    }
  }

  // The link itself always opens WhatsApp. A signed-in member's tap is also
  // recorded as "joined via Hub". Signed-out visitors just open the link.
  function onJoinClick() {
    if (signedIn && tf && !tf.joined && !closed)
      record('join', { source: 'hub_join' })
  }

  return (
    <span className="taskforceJoin">
      <a
        className={`btn btn-sm ${tf?.joined ? 'btn-secondary is-joined' : 'btn-secondary'}`}
        href={url}
        target="_blank"
        rel="noreferrer"
        aria-label={`${stream.chat.label || 'Join WhatsApp'}: ${stream.title}`}
        onClick={onJoinClick}
      >
        <WhatsApp size={16} aria-hidden />
        {tf?.joined ? 'Open chat' : 'Join'}
        <ExternalLink
          className="btnExtCue"
          size={13}
          strokeWidth={1.75}
          aria-hidden
        />
      </a>
      {tf?.joined && (
        <span className="taskforceJoinedState">
          <span className="reformPill tone-ok">
            <Check size={13} strokeWidth={2.5} aria-hidden /> Joined
          </span>
          <button
            type="button"
            className="linkButton"
            disabled={busy}
            onClick={() => record('leave')}
          >
            I left this group
          </button>
        </span>
      )}
      {tf && tf.joinedCount != null && (
        <span className="taskforceCount mono">
          {joinedLabel(tf.joinedCount)}
        </span>
      )}
      {closed && <span className="taskforceCount">Closed</span>}
      {error && (
        <span className="taskforceError" role="alert">
          {error}
        </span>
      )}
    </span>
  )
}

function ConfirmJoined({ stream, signedIn, onChange }) {
  const tf = stream.taskforce
  const [busy, setBusy] = useState(false)
  if (
    !signedIn ||
    !tf ||
    tf.joined ||
    tf.status === 'closed' ||
    !stream.chat?.url
  )
    return null
  return (
    <button
      type="button"
      className="linkButton taskforceConfirm"
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          const result = await apiPost(
            `/member/taskforces/${encodeURIComponent(tf.key)}/join`,
            { source: 'hub_confirm' },
          )
          onChange?.(tf.key, result)
        } finally {
          setBusy(false)
        }
      }}
    >
      Already in this group? Mark as joined
    </button>
  )
}

/** Workstream rows of the Home "Needs you" engagement card. */
export function TaskforceRows({ streams, signedIn, onChange }) {
  return (
    <ul className="reformList">
      {streams.map((s) => (
        <li key={s.id || s.title} className="reformRow">
          <div className="reformRowCopy">
            <strong>{s.title}</strong>
            {s.priority && (
              <span className="reformPill tone-warn">Priority</span>
            )}
            {s.summary && <span className="reformDetail">{s.summary}</span>}
            <DocLinks docs={s.docs} />
            <ConfirmJoined stream={s} signedIn={signedIn} onChange={onChange} />
          </div>
          <JoinControl stream={s} signedIn={signedIn} onChange={onChange} />
        </li>
      ))}
    </ul>
  )
}

export { DocLinks }
