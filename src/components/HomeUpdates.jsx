import { useEffect, useState } from 'react'
import {
  TbSpeakerphone as Megaphone,
  TbArrowRight as ArrowRight,
  TbX as Close,
} from 'react-icons/tb'
import { A } from './ui.jsx'
import { LinkedText } from './LinkedText.jsx'
import { SessionText } from './SessionText.jsx'
import { apiGet, apiPost } from '../lib/api.js'
import { setNotificationCounts } from '../lib/notificationCounts.js'
import { unreadUpdates } from '../../shared/homeUpdates.js'

const STORAGE_KEY = 'youngo-hub:read-updates'

function readSlugs() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    return Array.isArray(value) ? value.map(String) : []
  } catch {
    return []
  }
}

function saveSlugs(slugs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slugs.slice(-50)))
  } catch {
    // Private mode: the update simply shows again next visit.
  }
}

/**
 * In-app notices for new, unpinned announcements. Read state lives in this
 * browser and is mirrored to the account inbox, so reading an update on a
 * phone also clears it on a laptop.
 */
export function HomeUpdates({ updates, preview = false }) {
  const [read, setRead] = useState(readSlugs)
  const [open, setOpen] = useState(() => new Set())
  const toggle = (slug) =>
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(slug)) next.delete(slug)
      else next.add(slug)
      return next
    })
  useEffect(() => {
    if (preview) return undefined
    let alive = true
    apiGet('/member/notifications?limit=100')
      .then((data) => {
        if (!alive) return
        const synced = (data.items || [])
          .filter(
            (item) =>
              item.readAt &&
              ['announcement', 'group_mail'].includes(item.category) &&
              item.sourceType === 'announcement' &&
              item.sourceId,
          )
          .map((item) => String(item.sourceId))
        if (synced.length)
          setRead((current) => [...new Set([...current, ...synced])])
      })
      .catch(() => {
        /* Local read state still works without the inbox. */
      })
    return () => {
      alive = false
    }
  }, [preview])
  const items = preview ? updates : unreadUpdates(updates, read)
  if (!items.length) return null
  const markRead = (slug) => {
    if (preview) return
    const next = [...new Set([...read, slug])]
    setRead(next)
    saveSlugs(next)
    apiPost('/member/notifications/read', {
      sourceType: 'announcement',
      sourceId: slug,
    })
      .then(setNotificationCounts)
      .catch(() => {})
  }
  return (
    <section className="homeUpdates" aria-label="New updates">
      {items.map((item) => (
        <article key={item.slug} className="homeUpdate">
          {item.imageUrl ? (
            <img className="homeUpdatePoster" src={item.imageUrl} alt="" />
          ) : (
            <span className="homeUpdateIcon" aria-hidden>
              <Megaphone size={18} strokeWidth={1.75} />
            </span>
          )}
          <div className="homeUpdateCopy">
            <p className="homeUpdateEyebrow">
              <span className="homeUpdateNew">New</span>
              {item.wgName ? `Working group · ${item.wgName}` : 'Announcement'}
            </p>
            <h2 className="homeUpdateTitle">{item.title}</h2>
            {item.hook && (
              <p className="homeUpdateHook">
                <LinkedText text={item.hook} />
              </p>
            )}
            {!item.href && item.body && open.has(item.slug) && (
              <div className="homeUpdateBody" id={`update-${item.slug}-body`}>
                <SessionText text={item.body} />
              </div>
            )}
          </div>
          <div className="homeUpdateActions">
            {!item.href && item.body && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-expanded={open.has(item.slug)}
                aria-controls={`update-${item.slug}-body`}
                onClick={() => toggle(item.slug)}
              >
                {open.has(item.slug) ? 'Show less' : 'Read more'}
              </button>
            )}
            {item.href ? (
              <A
                href={item.href}
                className="btn btn-primary btn-sm"
                onClick={() => markRead(item.slug)}
              >
                Read more
                <ArrowRight size={16} strokeWidth={1.75} aria-hidden />
              </A>
            ) : item.ctaUrl ? (
              <a
                href={item.ctaUrl}
                className="btn btn-primary btn-sm"
                target="_blank"
                rel="noreferrer"
                onClick={() => markRead(item.slug)}
              >
                {item.ctaLabel || 'Open'}
              </a>
            ) : null}
            <button
              type="button"
              className="btn btn-ghost btn-sm homeUpdateDismiss"
              onClick={() => markRead(item.slug)}
              aria-label={`Mark as read: ${item.title}`}
            >
              <Close size={16} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        </article>
      ))}
    </section>
  )
}
