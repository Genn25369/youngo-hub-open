import { useState } from 'react'
import {
  TbPin as Pin,
  TbSpeakerphone as Megaphone,
  TbCoins as Coins,
  TbScale as Scale,
  TbBuilding as Building,
  TbBrandWhatsapp as WhatsApp,
  TbFolder as Folder,
  TbChevronDown as ChevronDown,
  TbExternalLink as ExternalLink,
} from 'react-icons/tb'
import { LifecycleTiming } from './ui.jsx'
import { DestinationIcon } from './DestinationLink.jsx'
import { isEngagementAnnouncement } from '../../shared/announcementEngagement.js'
import { EngagementConsultations } from './EngagementConsultations.jsx'
import { LinkedText } from './LinkedText.jsx'

const STREAM_ICONS = {
  comms: Megaphone,
  finance: Coins,
  governance: Scale,
  structure: Building,
}

function ExternalAction({ href, children, className }) {
  return (
    <a className={className} href={href} target="_blank" rel="noreferrer">
      {children}
      <ExternalLink
        className="btnExtCue"
        size={13}
        strokeWidth={1.75}
        aria-hidden
      />
    </a>
  )
}

function StreamTile({ stream }) {
  const [open, setOpen] = useState(false)
  const Icon = STREAM_ICONS[stream.icon] || Megaphone
  const docsId = `${stream.id}-docs`
  const hasDocs = stream.docs?.length > 0

  return (
    <article className="engagementStream">
      <div className="engagementStreamHead">
        <span className="engagementStreamIcon" aria-hidden>
          <Icon size={18} strokeWidth={1.75} />
        </span>
        <div className="engagementStreamCopy">
          <h4 className="engagementStreamTitle">{stream.title}</h4>
          <p className="engagementStreamSummary">{stream.summary}</p>
        </div>
      </div>
      {stream.chat?.url && (
        <ExternalAction
          className="btn btn-primary btn-sm engagementJoin"
          href={stream.chat.url}
        >
          <WhatsApp size={16} aria-hidden />
          {stream.chat.label || 'Join WhatsApp'}
        </ExternalAction>
      )}
      {hasDocs && (
        <>
          <button
            type="button"
            className="engagementDocsToggle"
            aria-expanded={open}
            aria-controls={docsId}
            onClick={() => setOpen((value) => !value)}
          >
            Documents
            <ChevronDown
              size={16}
              className={open ? 'is-open' : undefined}
              aria-hidden
            />
          </button>
          <div
            id={docsId}
            className={`engagementDocs${open ? ' is-open' : ''}`}
          >
            {stream.docs.map((doc) => (
              <ExternalAction
                key={`${doc.label}-${doc.url}`}
                className="engagementChip"
                href={doc.url}
              >
                {doc.label}
              </ExternalAction>
            ))}
          </div>
        </>
      )}
    </article>
  )
}

function EngagementCard({ item }) {
  const pack = item.pack?.url
    ? item.pack
    : item.ctaUrl
      ? { label: item.ctaLabel || 'Open the Resource Pack', url: item.ctaUrl }
      : null

  return (
    <article className="engagementCard">
      <header className="engagementHeader">
        <span className="engagementPin" aria-hidden>
          <Pin size={16} strokeWidth={2} />
        </span>
        <div className="engagementHeaderCopy">
          <p className="engagementEyebrow">Open to the constituency</p>
          <h3 className="engagementTitle">{item.title}</h3>
        </div>
      </header>
      {item.intro && (
        <p className="engagementIntro">
          <LinkedText text={item.intro} />
        </p>
      )}
      {item.callout?.body && (
        <p className="engagementCallout">
          {item.callout.title ? <strong>{item.callout.title} </strong> : null}
          <LinkedText text={item.callout.body} />
        </p>
      )}
      <EngagementConsultations
        item={item}
        heading="EPG + FP mandate consultations"
      />
      <div className="engagementStreams">
        {item.streams.map((stream) => (
          <StreamTile key={stream.id || stream.title} stream={stream} />
        ))}
      </div>
      <div className="engagementFooter">
        {item.community?.url && (
          <ExternalAction
            className="btn btn-secondary btn-sm"
            href={item.community.url}
          >
            <WhatsApp size={16} aria-hidden />
            {item.community.label}
          </ExternalAction>
        )}
        {pack?.url && (
          <ExternalAction className="btn btn-secondary btn-sm" href={pack.url}>
            <Folder size={16} aria-hidden />
            {pack.label}
          </ExternalAction>
        )}
      </div>
      {item.badge && <p className="engagementBadge">{item.badge}</p>}
    </article>
  )
}

function GenericPinnedBanner({ item }) {
  return (
    <div className="pinnedBanner">
      <span className="pinnedBannerIcon" aria-hidden>
        <Pin size={16} strokeWidth={2} />
      </span>
      <div className="pinnedBannerCopy">
        <p className="pinnedBannerEyebrow">Pinned announcement</p>
        <h3 className="pinnedBannerTitle">{item.title}</h3>
        <p className="pinnedBannerBody">
          <LinkedText text={item.body} />
        </p>
      </div>
      {(item.ctaUrl || item.ctaDeadlineAt) && (
        <div className="announcementActions pinnedBannerActions">
          {item.ctaDeadlineAt && (
            <LifecycleTiming iso={item.ctaDeadlineAt} label="Closes" />
          )}
          {item.ctaUrl && (
            <a
              className="btn btn-primary btn-sm"
              href={item.ctaUrl}
              target="_blank"
              rel="noreferrer"
            >
              <DestinationIcon url={item.ctaUrl} size={16} />
              {item.ctaLabel || 'Open'}
            </a>
          )}
        </div>
      )}
    </div>
  )
}

export function PinnedAnnouncement({ announcement }) {
  if (isEngagementAnnouncement(announcement)) {
    return <EngagementCard item={announcement} />
  }
  return <GenericPinnedBanner item={announcement} />
}
