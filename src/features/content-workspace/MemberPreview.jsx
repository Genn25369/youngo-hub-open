import { useState } from 'react'
import {
  TbDeviceDesktop as Desktop,
  TbDeviceMobile as Mobile,
} from 'react-icons/tb'
import { PinnedAnnouncement } from '../../components/PinnedAnnouncement.jsx'
import { HomeUpdates } from '../../components/HomeUpdates.jsx'
import { GroupAnnouncements } from '../../components/GroupJoin.jsx'
import { PublicPagePreview } from '../../components/PublicPageEditor.jsx'
import { SessionText } from '../../components/SessionText.jsx'
import { FilterPill } from '../../components/ui.jsx'
import { fmtDual } from '../../lib/time.js'
import { linkTextToPlain } from '../../../shared/linkText.js'
import { hookOf } from '../../../shared/sessionLayout.js'
import { TYPE_LABELS } from './contentForms.js'

function notificationText(payload) {
  return linkTextToPlain(String(payload.intro || payload.body || ''))
    .replace(/<[^>]*>/g, ' ')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220)
}

function Surface({ label, children }) {
  return (
    <figure className="memberPreviewSurface">
      <figcaption className="memberPreviewLabel">{label}</figcaption>
      <div className="memberPreviewStage">{children}</div>
    </figure>
  )
}

function AnnouncementPreview({ payload, groups = [] }) {
  const wg = payload.wg?.slug || payload.wg || ''
  const group = groups.find((item) => item.slug === wg)
  const item = { ...payload, slug: payload.slug || 'preview' }
  return (
    <>
      {payload.pinned ? (
        <Surface label="Home page · pinned card">
          <div className="pinnedStack">
            <PinnedAnnouncement announcement={item} />
          </div>
        </Surface>
      ) : (
        <Surface
          label={
            wg
              ? 'Home page · new update (Read more opens the group page)'
              : 'Home page · new update (members press Read more to open the text)'
          }
        >
          <HomeUpdates
            preview
            updates={[
              {
                slug: item.slug,
                title: item.title,
                wgName: wg ? group?.name || wg : null,
                href: wg ? `/groups/${wg}` : null,
                ctaUrl: item.ctaUrl || null,
                ctaLabel: item.ctaLabel || null,
                imageUrl: item.imageUrl || null,
                hook: hookOf(item.body),
                body: item.body || '',
              },
            ]}
          />
        </Surface>
      )}
      {wg && (
        <Surface label={`Working group page · ${group?.name || wg}`}>
          <GroupAnnouncements items={[item]} />
        </Surface>
      )}
      <Surface label="Notification (inbox and phone push), if members are notified">
        <div className="memberPreviewNotice">
          <strong>{payload.title}</strong>
          <span>{notificationText(payload)}</span>
        </div>
      </Surface>
    </>
  )
}

function EventPreview({ payload }) {
  return (
    <Surface label="Calendar · event page">
      <article className="card">
        <p className="meta">{TYPE_LABELS[payload.type] || payload.type}</p>
        <h3>{payload.title}</h3>
        {payload.startsAt && (
          <p className="meta mono">
            {fmtDual(new Date(payload.startsAt).toISOString())}
          </p>
        )}
        {payload.description && <SessionText text={payload.description} />}
      </article>
    </Surface>
  )
}

/**
 * A content item rendered with the same components members see. The phone
 * frame shows the 390 px width; layout switches that depend on the screen
 * size itself still follow this browser window.
 */
export function MemberPreview({ contentType, payload, groups }) {
  const [device, setDevice] = useState('desktop')
  if (!payload) return null
  return (
    <div className="memberPreview">
      <div className="pillRow" role="group" aria-label="Preview size">
        <FilterPill
          active={device === 'desktop'}
          icon={Desktop}
          onClick={() => setDevice('desktop')}
        >
          Desktop
        </FilterPill>
        <FilterPill
          active={device === 'mobile'}
          icon={Mobile}
          onClick={() => setDevice('mobile')}
        >
          Phone
        </FilterPill>
      </div>
      <div className={`memberPreviewFrame is-${device}`}>
        {contentType === 'announcement' ? (
          <AnnouncementPreview payload={payload} groups={groups} />
        ) : contentType === 'event' ? (
          <EventPreview payload={payload} />
        ) : contentType === 'page' ? (
          <PublicPagePreview payload={payload} />
        ) : (
          <pre className="mono">{JSON.stringify(payload, null, 2)}</pre>
        )}
      </div>
    </div>
  )
}
