import { SessionText } from './SessionText.jsx'
import {
  TbClipboardText as Form,
  TbSpeakerphone as Megaphone,
} from 'react-icons/tb'

/** A working group's own logo, when it has one. */
export function GroupLogo({ group, size = 'md', className = '' }) {
  if (!group?.logo) return null
  return (
    <img
      className={`groupLogo groupLogo-${size} ${className}`.trim()}
      src={group.logo}
      alt={group.logoAlt || `${group.name} logo`}
      width={size === 'lg' ? 112 : size === 'sm' ? 28 : 44}
      height={size === 'lg' ? 112 : size === 'sm' ? 28 : 44}
      loading="lazy"
      decoding="async"
    />
  )
}

/** Header for a group with its own logo: logo, name, and focus line. */
export function GroupBrandHeader({ group }) {
  return (
    <header className="groupBrandHeader">
      <GroupLogo group={group} size="lg" />
      <div className="groupBrandCopy">
        <p className="pageEyebrow">YOUNGO working group</p>
        <h1 className="pageTitle">{group.name}</h1>
        {group.focusLine && <p className="pageLead">{group.focusLine}</p>}
      </div>
    </header>
  )
}

/** Published announcements tagged with a working group. */
export function GroupAnnouncements({ items }) {
  if (!items?.length) return null
  return (
    <div className="groupNewsList">
      {items.map((item) => (
        <article
          key={item.slug || item.title}
          className="card groupNewsItem"
          id={item.slug ? `news-${item.slug}` : undefined}
        >
          <p className="groupNewsEyebrow">
            <Megaphone size={15} strokeWidth={1.75} aria-hidden />
            Announcement
            {item.publishedAt && (
              <time dateTime={item.publishedAt}>
                {new Date(item.publishedAt).toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </time>
            )}
          </p>
          <h3>{item.title}</h3>
          {item.imageUrl && (
            <figure className="groupNewsPoster">
              <img src={item.imageUrl} alt="" />
            </figure>
          )}
          <SessionText text={item.body} paraClassName="groupNewsBody" />
          {item.ctaUrl && (
            <div className="detailActions">
              <a
                className="btn btn-primary btn-sm"
                href={item.ctaUrl}
                target="_blank"
                rel="noreferrer"
              >
                <Form size={16} strokeWidth={1.75} aria-hidden />
                {item.ctaLabel || 'Open'}
              </a>
            </div>
          )}
        </article>
      ))}
    </div>
  )
}
