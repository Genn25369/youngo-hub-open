import { useState } from 'react'
import { apiPost, useApi } from '../lib/api.js'
import { A, Section } from './ui.jsx'
import { TbFlag as Flag } from 'react-icons/tb'

function formatDate(value) {
  if (!value) return ''
  return new Date(value).toLocaleDateString('en-GB', {
    timeZone: 'Europe/London',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/** The signed-in member's own taskforces ("joined via Hub"). */
export function MyTaskforces() {
  const query = useApi('/member/taskforces/mine')
  const [busy, setBusy] = useState('')
  const items = query.data?.items || []
  if (!items.length) return null

  async function act(key, action) {
    setBusy(key)
    try {
      await apiPost(`/member/taskforces/${encodeURIComponent(key)}/${action}`)
      query.retry?.()
    } finally {
      setBusy('')
    }
  }

  return (
    <Section label="My taskforces">
      <div className="card cardTight">
        <ul className="profileList myTaskforceList">
          {items.map((item) => (
            <li key={item.key}>
              <Flag size={14} strokeWidth={1.75} aria-hidden />{' '}
              <strong>{item.title}</strong> · {item.campaignTitle}
              <span className="profileTaskforceMeta">
                {item.leftAt
                  ? `Left ${formatDate(item.leftAt)} (joined via Hub ${formatDate(item.joinedAt)})`
                  : `Joined via Hub ${formatDate(item.joinedAt)}`}
                {item.cardSlug && (
                  <>
                    {' · '}
                    <A href="/" className="inlineLink">
                      See the card on Home
                    </A>
                  </>
                )}
                {' · '}
                {item.leftAt ? (
                  <button
                    type="button"
                    className="linkButton"
                    disabled={busy === item.key || item.status === 'closed'}
                    onClick={() => act(item.key, 'join')}
                  >
                    Rejoin
                  </button>
                ) : (
                  <button
                    type="button"
                    className="linkButton"
                    disabled={busy === item.key}
                    onClick={() => act(item.key, 'leave')}
                  >
                    I left this group
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
        <p className="meta">
          Recorded when you tap Join on the Hub. Only you and Hub admins can see
          this list.
        </p>
      </div>
    </Section>
  )
}
