import { useEffect, useState } from 'react'
import { TbNotes as Notes } from 'react-icons/tb'
import {
  submissionMissionAccess,
  targetKey,
} from '../../shared/stocktake2026.js'
import { SubmissionLinksMission } from '../components/SubmissionLinksMission.jsx'
import { A, Button, PageHeader } from '../components/ui.jsx'
import { useAccount } from '../lib/accountContext.jsx'
import { apiGet, apiPost } from '../lib/api.js'

const QUESTIONS = [
  'The group name, and who can confirm the record',
  'What you focused on through 2026',
  'Public links: submissions, statements, events, briefs',
  'What you did at COP31',
  'What should carry on the road to COP32',
]

function targetLabel(target) {
  return target.trackLabel
    ? `${target.label} · ${target.trackLabel}`
    : target.label
}

export function StocktakeIntro() {
  return (
    <main className="mandateGate">
      <div className="mandateShell stack">
        <p className="meta">2026 record</p>
        <h1>Open your group's 2026 record</h1>
        <p>
          Working Group Contact Points can sign in to file their group’s final
          2026 submission links.
        </p>
        <p>
          Sign in with the email address that received the letter. Then file a
          short record here. COP31 closed on 22 November. Include what you did
          there, and what should carry toward COP32.
        </p>
        <ul className="stack">
          {QUESTIONS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <A className="btn btn-primary" href="/signin?next=/2026">
          Sign in
        </A>
        <A href="/join?mandate=contact-points">
          I do not have a Hub account yet
        </A>
        <p className="meta">
          The record is filed on this page. There is no email to send.
        </p>
      </div>
    </main>
  )
}

function Entry({ entry }) {
  const track = entry.track ? ` · ${entry.track}` : ''
  return (
    <article className="card cardTight stack">
      <strong>
        {entry.label}
        {track}
      </strong>
      <p className="meta">
        {entry.confirmer}
        {entry.own ? ' · your note' : ''}
      </p>
      <p>{entry.focus}</p>
      {entry.links ? <p>{entry.links}</p> : null}
      {entry.cop31 ? <p>{entry.cop31}</p> : null}
      {entry.towardCop32 ? <p>{entry.towardCop32}</p> : null}
    </article>
  )
}

export function Stocktake2026() {
  const { account } = useAccount()
  const mission = submissionMissionAccess(account)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState({
    target: '',
    confirmer: '',
    focus: '',
    links: '',
    cop31: '',
    towardCop32: '',
  })
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let alive = true
    apiGet('/member/stocktake-2026')
      .then((result) => {
        if (!alive) return
        setData(result)
        const first = result.targets?.[0]
        if (first) {
          setForm((current) => ({
            ...current,
            target: current.target || targetKey(first),
          }))
        }
      })
      .catch((err) => {
        if (alive) setError(err.message)
      })
    return () => {
      alive = false
    }
  }, [])

  async function submit() {
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      const result = await apiPost('/member/stocktake-2026', form)
      setData((current) => ({
        ...current,
        entries: [result.entry, ...(current?.entries || [])],
      }))
      setSaved(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const targets = data?.targets || []
  const set = (key) => (event) =>
    setForm((current) => ({ ...current, [key]: event.target.value }))

  return (
    <div className="stack">
      <PageHeader
        icon={Notes}
        title="2026 record"
        description="File what your group did in 2026, including at COP31, and what should carry toward COP32. By Friday 12 December 2026."
      />
      {(mission.targets.length > 0 || mission.focalPoint) && (
        <SubmissionLinksMission key={account.id} />
      )}
      {error && <p className="meta">{error}</p>}
      {data && targets.length === 0 && (
        <div className="card cardTight stack">
          <p>
            {data.focalPoint
              ? 'Your focal point account is recognised. Contact points file the group record from this page.'
              : 'This page opens for the email address on the 2026 mandate list. Sign in with that address, or create the account with it.'}
          </p>
          <A href="/join?next=/2026">Create your Hub account</A>
        </div>
      )}
      {targets.length > 0 && (
        <div className="card cardTight stack">
          {targets.length > 1 && (
            <label className="field">
              <span>Group</span>
              <select
                className="input"
                value={form.target}
                onChange={set('target')}
              >
                {targets.map((target) => (
                  <option key={targetKey(target)} value={targetKey(target)}>
                    {targetLabel(target)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {targets.length === 1 && <p>Group: {targetLabel(targets[0])}</p>}
          {targets.some((target) => target.slug === 'energy') && (
            <p className="meta">
              Energy is covering Mitigation and Technology this year. Add those
              tracks in the same note, or file them under their own label if
              that is your mandate.
            </p>
          )}
          <label className="field">
            <span>Who can confirm this record</span>
            <input
              className="input"
              value={form.confirmer}
              onChange={set('confirmer')}
            />
          </label>
          <label className="field">
            <span>What you focused on through 2026</span>
            <textarea
              className="input textarea"
              rows="4"
              value={form.focus}
              onChange={set('focus')}
            />
          </label>
          <label className="field">
            <span>Public links</span>
            <textarea
              className="input textarea"
              rows="3"
              value={form.links}
              onChange={set('links')}
              placeholder="https://"
            />
          </label>
          <label className="field">
            <span>What you did at COP31</span>
            <textarea
              className="input textarea"
              rows="3"
              value={form.cop31}
              onChange={set('cop31')}
            />
          </label>
          <label className="field">
            <span>What should carry on the road to COP32</span>
            <textarea
              className="input textarea"
              rows="3"
              value={form.towardCop32}
              onChange={set('towardCop32')}
            />
          </label>
          {saved && <p className="meta">Saved on the Hub.</p>}
          <Button variant="primary" disabled={busy} onClick={submit}>
            Save this record
          </Button>
        </div>
      )}
      {(data?.entries || []).map((entry) => (
        <Entry key={entry.id} entry={entry} />
      ))}
    </div>
  )
}
