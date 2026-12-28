import { useEffect, useRef, useState } from 'react'
import { TbRosetteDiscountCheck as BadgeCheck } from 'react-icons/tb'
import { ORIGINS, roleKindLabel } from '../../shared/representation.js'
import { doneOutcome, QUEUE_TABS, splitQueue } from '../../shared/roleQueue.js'
import {
  RoleBodyField,
  RoleKindField,
  bodyPayload,
} from '../components/RoleBodyFields.jsx'
import { Async, Button, PageHeader, Section } from '../components/ui.jsx'
import { apiPost, useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'

const EMPTY = {
  kind: '',
  title: '',
  bodySlug: '',
  bodyLabel: '',
  origin: 'body_request',
  originNote: '',
  evidenceUrl: '',
}

function InviteForm() {
  const [form, setForm] = useState({ ...EMPTY, email: '' })
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key) => (value) =>
    setForm((current) => ({ ...current, [key]: value }))

  async function submit() {
    setBusy(true)
    setError('')
    setLink('')
    try {
      const result = await apiPost('/member/role-invites', {
        ...form,
        ...bodyPayload(form.kind, form.bodySlug, form.bodyLabel),
      })
      setLink(`${window.location.origin}${result.url}`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card cardTight stack roleFields">
      <label className="field">
        <span>Their email address</span>
        <input
          className="input"
          type="email"
          value={form.email}
          onChange={(event) => set('email')(event.target.value)}
        />
      </label>
      <RoleKindField kind={form.kind} onChange={set('kind')} />
      <RoleBodyField
        kind={form.kind}
        bodySlug={form.bodySlug}
        bodyLabel={form.bodyLabel}
        onSlug={set('bodySlug')}
        onLabel={set('bodyLabel')}
      />
      <label className="field">
        <span>Title</span>
        <input
          className="input"
          value={form.title}
          onChange={(event) => set('title')(event.target.value)}
        />
      </label>
      {error && <p className="meta">{error}</p>}
      {link && (
        <p className="meta">
          Send this link. It works once, for that email, for 14 days: {link}
        </p>
      )}
      <Button variant="primary" disabled={busy} onClick={submit}>
        Create invite link
      </Button>
    </div>
  )
}

function ClaimForm({ onDone }) {
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key) => (value) =>
    setForm((current) => ({ ...current, [key]: value }))

  async function submit() {
    setBusy(true)
    setError('')
    try {
      await apiPost('/member/roles', {
        ...form,
        ...bodyPayload(form.kind, form.bodySlug, form.bodyLabel),
      })
      setForm(EMPTY)
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card cardTight stack roleFields">
      <RoleKindField kind={form.kind} onChange={set('kind')} />
      <RoleBodyField
        kind={form.kind}
        bodySlug={form.bodySlug}
        bodyLabel={form.bodyLabel}
        onSlug={set('bodySlug')}
        onLabel={set('bodyLabel')}
      />
      <label className="field">
        <span>How this role came about</span>
        <select
          className="input"
          value={form.origin}
          onChange={(event) => set('origin')(event.target.value)}
        >
          {ORIGINS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Note</span>
        <textarea
          className="input textarea"
          rows="3"
          value={form.originNote}
          onChange={(event) => set('originNote')(event.target.value)}
        />
      </label>
      <label className="field">
        <span>Link that shows you were elected or appointed</span>
        <input
          className="input"
          value={form.evidenceUrl}
          onChange={(event) => set('evidenceUrl')(event.target.value)}
          placeholder="https://"
        />
      </label>
      {error && <p className="meta">{error}</p>}
      <Button variant="primary" disabled={busy} onClick={submit}>
        Submit your role for review
      </Button>
    </div>
  )
}

function ClaimList({ claims, canConfirm, onDone }) {
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  async function act(path, body) {
    setError('')
    try {
      await apiPost(path, body)
      onDone()
    } catch (err) {
      setError(err.message)
    }
  }

  if (!claims.length)
    return <p className="meta">You have not submitted a role yet.</p>
  return (
    <div className="stack">
      {error && <p className="meta">{error}</p>}
      {claims.map((claim) => (
        <article key={claim.id} className="card cardTight">
          <strong>{claim.title}</strong>
          <p className="meta">
            {roleKindLabel(claim.kind)} · {claim.bodyLabel} ·{' '}
            <strong className="chip">{claimStatusLabel(claim.status)}</strong>
            {claim.holderName ? ` · ${claim.holderName}` : ''}
          </p>
          {claim.status === 'denied' ? (
            <p>
              <strong>Denied.</strong>
              {claim.returnNote && !/^denied\.?$/i.test(claim.returnNote.trim())
                ? ' ' + claim.returnNote
                : ''}
            </p>
          ) : (
            claim.returnNote && <p>{claim.returnNote}</p>
          )}
          {canConfirm &&
            claim.status !== 'confirmed' &&
            claim.status !== 'ended' && (
              <div className="stack">
                <Button
                  sm
                  variant="primary"
                  onClick={() => act(`/member/roles/${claim.id}/confirm`)}
                >
                  Confirm
                </Button>
                <label className="field">
                  <span>Note to send back</span>
                  <input
                    className="input"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>
                <Button
                  sm
                  onClick={() =>
                    act(`/member/roles/${claim.id}/return`, { note })
                  }
                >
                  Send back
                </Button>
              </div>
            )}
        </article>
      ))}
    </div>
  )
}

const CLAIM_STATUS_LABELS = {
  claimed: 'Waiting to be checked',
  returned: 'Sent back',
  confirmed: 'Confirmed',
  denied: 'Denied',
  ended: 'Ended',
}

function claimStatusLabel(status) {
  return CLAIM_STATUS_LABELS[status] || status
}

function shortDate(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

const TAB_EMPTY = {
  new: 'No new role requests.',
  sent_back: 'Nothing is waiting on the person to reply.',
  done: 'No checked role requests yet.',
}

function ReviewCard({ card, tab, onDone }) {
  const [mode, setMode] = useState(null) // null | 'return' | 'deny'
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const who = card.holderName || 'Member'

  async function run(action) {
    setError('')
    setBusy(true)
    try {
      for (const id of card.ids) {
        if (action === 'approve')
          await apiPost(`/member/roles/${id}/confirm`, {})
        else if (action === 'return')
          await apiPost(`/member/roles/${id}/return`, { note })
        else if (action === 'deny')
          await apiPost(`/member/roles/${id}/deny`, { note: note.trim() })
      }
      setMode(null)
      setNote('')
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const canAct = tab !== 'done'
  return (
    <article className="rqCard" data-tab={tab}>
      <div className="rqCardHead">
        <strong className="rqPerson">{who}</strong>
        {card.requestCount > 1 && (
          <span className="rqBadge">{card.requestCount} requests</span>
        )}
        {tab === 'done' && (
          <span
            className={'rqBadge rqOutcome-' + doneOutcome(card).toLowerCase()}
          >
            {doneOutcome(card)}
          </span>
        )}
        {tab === 'sent_back' && <span className="rqBadge">Sent back</span>}
      </div>
      <p className="rqRole">{card.title}</p>
      <p className="rqMeta">
        {card.title
          .toLowerCase()
          .startsWith(roleKindLabel(card.kind).toLowerCase())
          ? card.bodyLabel
          : roleKindLabel(card.kind) + ' · ' + card.bodyLabel}{' '}
        · {shortDate(card.createdAt)}
      </p>
      {card.originNote && (
        <p className="rqNote">
          <span className="rqNoteLabel">Their note: </span>
          {card.originNote}
        </p>
      )}
      {card.evidenceUrl && (
        <p className="rqMeta">
          <a href={card.evidenceUrl} target="_blank" rel="noreferrer">
            Evidence link
          </a>
        </p>
      )}
      {card.returnNote && tab !== 'new' && (
        <p className="rqNote">
          <span className="rqNoteLabel">
            {tab === 'sent_back' ? 'Sent back with: ' : 'Reviewer note: '}
          </span>
          {card.returnNote}
        </p>
      )}
      {error && (
        <p className="rqError" role="alert">
          {error}
        </p>
      )}
      {canAct && !mode && (
        <div className="rqActions">
          <Button
            variant="primary"
            disabled={busy}
            aria-label={'Approve: ' + who + ', ' + card.title}
            onClick={() => run('approve')}
          >
            Approve
          </Button>
          <Button
            disabled={busy}
            aria-expanded={false}
            aria-label={'Send back: ' + who + ', ' + card.title}
            onClick={() => setMode('return')}
          >
            Send back
          </Button>
          <Button
            disabled={busy}
            className="rqDeny"
            aria-label={'Deny: ' + who + ', ' + card.title}
            onClick={() => setMode('deny')}
          >
            Deny
          </Button>
        </div>
      )}
      {canAct && mode && (
        <div className="rqNoteBox">
          <label className="field">
            <span>
              {mode === 'return'
                ? 'What should they change? (sent to them)'
                : 'Why is it denied? (optional, sent to them)'}
            </span>
            <textarea
              className="input textarea"
              rows="3"
              value={note}
              autoFocus
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="rqActions">
            <Button
              variant="primary"
              disabled={busy || (mode === 'return' && note.trim().length < 3)}
              onClick={() => run(mode)}
            >
              {mode === 'return' ? 'Send back' : 'Deny request'}
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                setMode(null)
                setNote('')
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </article>
  )
}

function ReviewQueue({ claims, onDone }) {
  const [tab, setTab] = useState('new')
  const split = splitQueue(claims)
  const groups = split.groups[tab]
  return (
    <div className="rqQueue">
      <div className="rqTabs" role="tablist" aria-label="Role requests">
        {QUEUE_TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={'rqTab-' + key}
            aria-selected={tab === key}
            aria-controls="rqPanel"
            className={'rqTab' + (tab === key ? ' is-active' : '')}
            onClick={() => setTab(key)}
          >
            {label} <span className="rqCount">{split.counts[key]}</span>
          </button>
        ))}
      </div>
      <div
        id="rqPanel"
        role="tabpanel"
        aria-labelledby={'rqTab-' + tab}
        className="rqPanel"
      >
        {!groups.length && <p className="meta">{TAB_EMPTY[tab]}</p>}
        {groups.map((team) => (
          <section key={team.key} className="rqTeam">
            <h3 className="rqTeamTitle">
              {team.label}{' '}
              <span className="rqCount">
                {team.cards.reduce((sum, card) => sum + card.requestCount, 0)}
                {team.cards.reduce(
                  (sum, card) => sum + card.requestCount,
                  0,
                ) === 1
                  ? ' request'
                  : ' requests'}
              </span>
            </h3>
            <div className="rqCards">
              {team.cards.map((card) => (
                <ReviewCard
                  key={card.tab + card.id}
                  card={card}
                  tab={tab}
                  onDone={onDone}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

export function MyRole() {
  const query = useApi('/member/roles')
  const { account } = useAccount()
  const [inviteError, setInviteError] = useState('')
  const inviteStarted = useRef(false)
  const retry = useRef(query.retry)
  retry.current = query.retry

  useEffect(() => {
    if (inviteStarted.current) return undefined
    const token = new URLSearchParams(window.location.search).get('invite')
    if (!token) return undefined
    inviteStarted.current = true
    window.history.replaceState({}, '', '/role')
    let alive = true
    apiPost(`/member/role-invites/${encodeURIComponent(token)}/accept`)
      .then(() => {
        if (alive) retry.current()
      })
      .catch((err) => {
        if (alive) setInviteError(err.message)
      })
    return () => {
      alive = false
    }
  }, [])
  return (
    <div className="stack">
      <PageHeader
        icon={BadgeCheck}
        title="My YOUNGO role"
        description="Tell us about the role you hold in YOUNGO. After a YOUNGO admin or a GCT member checks it, your role appears on the public Representation page, which lists who currently represents YOUNGO."
      />
      {inviteError && <p className="meta">{inviteError}</p>}
      <Async query={query}>
        {(data) => (
          <>
            <Section label="Tell us about your role">
              <ClaimForm onDone={query.retry} />
            </Section>
            <Section label="Roles you have submitted">
              <ClaimList
                claims={data.claims || []}
                canConfirm={false}
                onDone={query.retry}
              />
            </Section>
            {data.access?.canConfirm && (
              <Section label="Invite someone to add their role">
                <InviteForm />
              </Section>
            )}
            {data.access?.canConfirm && (
              <Section label="Role requests to check">
                <ReviewQueue
                  claims={(data.queue || []).filter(
                    (claim) => claim.accountId !== account?.id,
                  )}
                  onDone={query.retry}
                />
              </Section>
            )}
          </>
        )}
      </Async>
    </div>
  )
}
