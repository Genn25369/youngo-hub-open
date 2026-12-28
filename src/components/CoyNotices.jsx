import { useEffect, useState } from 'react'
import { TbSpeakerphone as Megaphone } from 'react-icons/tb'
import { apiGet } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import { Empty } from './ui.jsx'

export function CoyNotices() {
  const { account } = useAccount()
  const [items, setItems] = useState([])
  const [allowlisted, setAllowlisted] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!account) {
      setItems([])
      return
    }
    apiGet('/member/coy/notices')
      .then((data) => {
        setItems(data.items || [])
        setAllowlisted(data.allowlisted !== false)
      })
      .catch((thrown) => setError(thrown.message))
  }, [account])

  if (!account) {
    return (
      <Empty
        icon={Megaphone}
        title="Sign in for COY notices"
        body="Allowlisted COY participants see organizer announcements here after signing in."
      />
    )
  }

  if (error) {
    return <p className="metaMuted">{error}</p>
  }

  if (!allowlisted) {
    return (
      <Empty
        icon={Megaphone}
        title="Not on the COY participant list"
        body="Organizers allowlist COY participants for notices and alerts. Ask a COY organizer if you should be included."
      />
    )
  }

  if (!items.length) {
    return (
      <Empty
        icon={Megaphone}
        title="No COY notices yet"
        body="When organizers post programme updates or session changes, they will show here."
      />
    )
  }

  return (
    <div className="stack">
      {items.map((notice) => (
        <article key={notice.id} className="card cardTight coyNoticeCard">
          <h3>{notice.title}</h3>
          <p className="meta">{notice.body}</p>
          <p className="metaMuted mono">
            {new Date(notice.createdAt).toLocaleString()}
            {notice.channels?.length ? ` · ${notice.channels.join(', ')}` : ''}
          </p>
        </article>
      ))}
    </div>
  )
}
