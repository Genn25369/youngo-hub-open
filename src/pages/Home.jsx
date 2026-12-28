import { FeedbackHeading } from '../components/FeedbackButton.jsx'
import { useMemo, useState } from 'react'
import { useApi } from '../lib/api.js'
import { A, Async, Section, Empty } from '../components/ui.jsx'
import { GroupCard } from '../components/cards.jsx'
import { AddToCalendar } from '../components/AddToCalendar.jsx'
import { SB66_OPENS_AT, useUtcClock } from '../components/MissionConsole.jsx'
import { GYS_COP31_OUTCOMES } from '../content/gysCop31Outcomes.js'
import { fmtDual, fmtMoment, localTz } from '../lib/time.js'
import {
  attentionCards,
  buildAgenda,
  filterAgenda,
  isEngagement,
  sb66Runway,
  timeLeft,
  waffleCells,
} from '../lib/homeAgenda.js'
import { shouldOfferAgentConnect } from '../lib/agentConnect.js'
import { shouldOfferMailDesk } from '../../shared/mailDesk.js'
import { canManageGys } from '../../shared/gysPage.js'
import { useAccount } from '../lib/accountContext.jsx'
import { PinnedAnnouncement } from '../components/PinnedAnnouncement.jsx'
import { EngagementConsultations } from '../components/EngagementConsultations.jsx'
import { ClosingSoonCards } from '../components/FilingList.jsx'
import { ThisWeek } from '../components/ThisWeek.jsx'
import { HomeUpdates } from '../components/HomeUpdates.jsx'
import {
  ChristmasCountdown,
  ChristmasSwitch,
} from '../components/ChristmasControls.jsx'
import {
  Sleigh,
  SnowyLobster,
  TwelveGifts,
} from '../components/ChristmasLayer.jsx'
import { useChristmas } from '../lib/season.js'
import {
  TaskforceRows,
  mergeStreams,
  useCardTaskforces,
} from '../components/TaskforceStreams.jsx'
import {
  TbRadio as Radio,
  TbCalendarOff as CalendarOff,
  TbUsers as Users,
  TbArrowUpRight as ArrowUpRight,
  TbBriefcase as Briefcase,
  TbClipboardCheck as ClipboardCheck,
  TbTools as PenTool,
  TbFilePencil as FilePenLine,
  TbSitemap as Network,
  TbBuilding as Building2,
  TbShield as Shield,
  TbCircleCheck as CircleCheck,
  TbProgress as Progress,
  TbAlarm as Alarm,
  TbKey as Key,
  TbMail as Mail,
  TbStack2 as Layers,
  TbUsersPlus as UsersPlus,
  TbBrandWhatsapp as WhatsApp,
  TbFolder as Folder,
  TbExternalLink as ExternalLink,
} from 'react-icons/tb'
import { LinkedText } from '../components/LinkedText.jsx'

function LiveBanner({ event }) {
  return (
    <div className="liveBanner">
      <span className="liveDot pulse" />
      <div className="liveBannerCopy">
        <p className="liveBannerTitle">
          <Radio size={14} strokeWidth={1.75} aria-hidden />
          {event.title} — live now
        </p>
        <p className="mono liveBannerTime">{fmtDual(event.startsAt)}</p>
      </div>
      {event.meetingUrl && (
        <a
          className="btn btn-primary btn-glow btn-sm"
          href={event.meetingUrl}
          target="_blank"
          rel="noreferrer"
        >
          Join
        </a>
      )}
    </div>
  )
}

function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`
}

function weekSummary({ days, cards }) {
  const today = days.find((d) => d.isToday)
  const dueToday = today?.items.filter(
    (i) => i.kind !== 'meeting' && !i.past,
  ).length
  const meetings = days.reduce(
    (n, d) => n + d.items.filter((i) => i.kind === 'meeting').length,
    0,
  )
  const deadlines = days.reduce(
    (n, d) => n + d.items.filter((i) => i.kind !== 'meeting' && !i.past).length,
    0,
  )
  const parts = []
  if (deadlines > 0)
    parts.push(plural(deadlines, 'deadline') + ' in the next 7 days')
  if (dueToday) parts.push(`${dueToday} due today`)
  if (meetings)
    parts.push(
      plural(meetings, 'meeting') + (deadlines ? '' : ' in the next 7 days'),
    )
  if (!parts.length) {
    return cards.length > 0
      ? ''
      : 'No meetings or deadlines in the next 7 days.'
  }
  const text = parts.join(', ').replace(/, ([^,]*)$/, ' and $1')
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
}

export function Home() {
  const feed = useApi('/feed')
  const groups = useApi('/groups')
  const workspaces = useApi('/member/workspace')
  const submissions = useApi('/submissions')
  const { account } = useAccount()
  const christmas = useChristmas() === 'on'
  const now = useUtcClock(60000)
  const tz = localTz()
  const today = fmtMoment(now.toISOString(), tz)

  const workspaceError = Boolean(account && workspaces.error)
  const joinedSlugs = (workspaces.data?.items || []).map((w) => w.wg_slug)

  return (
    <div className="homeAgenda">
      <Async query={feed} skeletons={4}>
        {(data) => {
          const days = buildAgenda({
            week: data.week,
            closing: data.closing,
            now,
            tz,
          })
          const cards = attentionCards({
            closing: data.closing,
            pinned: data.pinned,
            hasWorkspace:
              joinedSlugs.length > 0 || workspaces.loading || workspaceError,
            now,
          })
          const otherPinned = data.pinned.filter((a) => !isEngagement(a))
          const lead = weekSummary({ days, cards })
          return (
            <>
              {data.live && <LiveBanner event={data.live} />}
              <header className="homeAgendaHeader">
                {christmas && <Sleigh now={now} />}
                <div className="homeAgendaDate mono">
                  <span className="homeAgendaDateMeta">
                    <span>
                      {today.day} · {today.localTime}
                      {today.isUtc ? ' UTC' : ` ${today.localZone}`}
                      {!today.isUtc && ` · ${today.utcTime} UTC`}
                    </span>
                    {christmas && <ChristmasCountdown now={now} />}
                  </span>
                  <ChristmasSwitch compact />
                </div>
                <h1 className="homeAgendaTitle">Your week in YOUNGO</h1>
                {lead && <p className="homeAgendaLead">{lead}</p>}
              </header>

              <div className="homeAgendaColumns">
                <div className="agendaFeed">
                  {cards.length > 0 && (
                    <NeedsYou cards={cards} now={now} tz={tz} />
                  )}

                  <HomeUpdates updates={data.updates || []} />

                  {workspaceError && (
                    <p role="status">
                      Your groups could not load. Showing the full agenda.{' '}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={workspaces.retry}
                      >
                        Retry
                      </button>
                    </p>
                  )}
                  <AgendaFeed days={days} groupSlugs={joinedSlugs} />

                  {data.filings?.length > 0 && (
                    <section
                      className="homeFilings"
                      aria-labelledby="home-filings-title"
                    >
                      <div className="homeFilingsHead">
                        <div className="homeFilingsTitle">
                          <FeedbackHeading
                            id="home-filings-title"
                            title="Submissions"
                          />
                          <span className="homeFilingsBadge">Closing soon</span>
                        </div>
                        <A href="/submissions">
                          All {data.filings.length} submissions
                        </A>
                      </div>
                      <ClosingSoonCards
                        filings={data.filings}
                        now={now}
                        labelledBy="home-filings-title"
                      />
                    </section>
                  )}

                  <ThisWeek
                    directoryHref="/groups"
                    allHref="/submissions"
                    allLabel="All open submissions"
                  />
                </div>

                <aside
                  className="homeAgendaRail"
                  aria-label="Milestones and insights"
                >
                  {christmas && <TwelveGifts now={now} />}
                  <Sb66Panel now={now} submissions={submissions} />
                  <GysPanel />
                </aside>
              </div>

              {otherPinned.length > 0 && (
                <aside
                  className="homeAnnouncements"
                  aria-label="Pinned announcements"
                >
                  <div className="pinnedStack">
                    {otherPinned.map((a) => (
                      <PinnedAnnouncement
                        key={a.slug || a.title}
                        announcement={a}
                      />
                    ))}
                  </div>
                </aside>
              )}

              {joinedSlugs.length > 0 && (
                <WorkspaceSection groups={groups} workspaces={workspaces} />
              )}
              <ResponsibilitySection account={account} />
            </>
          )
        }}
      </Async>
    </div>
  )
}

/* ---------- Needs you: adaptive cards ---------- */

function NeedsYou({ cards, now, tz }) {
  return (
    <section className="needsYou" aria-labelledby="needs-you-title">
      <h2 id="needs-you-title" className="homeEyebrow">
        Needs you
      </h2>
      <div className="needsYouGrid">
        {cards.map((card) => {
          if (card.type === 'deadline')
            return <DeadlineCard key="deadline" card={card} now={now} tz={tz} />
          if (card.type === 'engagement')
            return (
              <ReformsCard
                key={card.item.slug || card.item.title}
                card={card}
              />
            )
          return <JoinCard key="join" />
        })}
      </div>
    </section>
  )
}

function DeadlineCard({ card, now, tz }) {
  const { item } = card
  const isDecision = item.kind === 'decision'
  const href =
    item.kind === 'filing'
      ? '/calendar/' + item.slug
      : `${isDecision ? '/council' : '/submissions'}/${item.slug}`
  const at = fmtMoment(item.deadlineAt, tz)
  const sameDay = at.day === fmtMoment(now.toISOString(), tz).day
  return (
    <article className={`needsCard needsCardDeadline is-${card.size}`}>
      <div className="needsCardTop">
        <span className="needsCardEyebrow">
          <Alarm size={15} strokeWidth={2} aria-hidden />
          {isDecision ? 'Decision' : 'Deadline'}
          {sameDay ? ' today' : ` · ${at.day}`}
        </span>
        <span className="needsCardClock mono" aria-label="Time left">
          {timeLeft(item.deadlineAt, now)}
        </span>
      </div>
      <h3 className="needsCardTitle">{item.title}</h3>
      <p className="needsCardMeta mono">
        Closes {at.localTime}
        {!at.isUtc && ` ${at.localZone} · ${at.utcTime} UTC`}
        {item.wg?.name && <span> · {item.wg.name}</span>}
      </p>
      <div className="needsCardActions">
        <A href={href} className="btn btn-primary">
          {isDecision ? 'Review decision' : 'Open submission'}
        </A>
        <span className="needsCardReason">{card.reason}</span>
      </div>
    </article>
  )
}

/** The pinned Reforms engagement announcement, as a compact worklist. */
function ReformsCard({ card }) {
  const { item } = card
  const { account } = useAccount()
  const signedIn = Boolean(account?.id)
  const { card: tfCard, refresh } = useCardTaskforces(item.slug)
  // Render from the taskforce model when the card has a campaign; otherwise
  // fall back to the workstreams stored in the card's content.
  const rows = mergeStreams(card.streams, tfCard) || card.streams
  const onTaskforceChange = () => refresh()
  const pack = item.pack?.url
    ? item.pack
    : item.ctaUrl
      ? { label: item.ctaLabel || 'Open the Resource Pack', url: item.ctaUrl }
      : null
  return (
    <article className="needsCard needsCardReforms">
      <div className="needsCardTop">
        <span className="needsCardEyebrow is-accent">
          <Layers size={15} strokeWidth={2} aria-hidden />
          Reforms · {plural(rows.length, 'workstream')} open
        </span>
        {item.badge && <span className="reformBadge">{item.badge}</span>}
      </div>
      <h3 className="needsCardTitle">{item.title}</h3>
      {item.callout?.body && (
        <p className="reformCallout">
          {item.callout.title ? <strong>{item.callout.title} </strong> : null}
          <LinkedText text={item.callout.body} />
        </p>
      )}
      <EngagementConsultations
        item={item}
        heading="EPG + FP mandate consultations"
        className="reformConsultations"
      />
      <TaskforceRows
        streams={rows}
        signedIn={signedIn}
        onChange={onTaskforceChange}
      />
      <div className="needsCardActions">
        {item.community?.url && (
          <a
            className="btn btn-secondary btn-sm"
            href={item.community.url}
            target="_blank"
            rel="noreferrer"
          >
            <WhatsApp size={16} aria-hidden />
            {item.community.label}
            <ExternalLink
              size={13}
              strokeWidth={1.75}
              aria-hidden
              className="btnExtCue"
            />
          </a>
        )}
        {pack?.url && (
          <a
            className="btn btn-secondary btn-sm"
            href={pack.url}
            target="_blank"
            rel="noreferrer"
          >
            <Folder size={16} aria-hidden />
            {pack.label}
            <ExternalLink
              size={13}
              strokeWidth={1.75}
              aria-hidden
              className="btnExtCue"
            />
          </a>
        )}
        <span className="needsCardReason">{card.reason}</span>
      </div>
    </article>
  )
}

function JoinCard() {
  return (
    <article className="needsCard needsCardJoin">
      <h3 className="needsCardTitle">
        Follow a group to see its calls and deadlines here.
      </h3>
      <A href="/groups" className="btn btn-secondary">
        <UsersPlus size={18} aria-hidden />
        Find a working group
      </A>
    </article>
  )
}

/* ---------- Day-by-day agenda ---------- */

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'deadlines', label: 'Deadlines' },
  { key: 'meetings', label: 'Meetings' },
  { key: 'groups', label: 'My groups' },
]

function AgendaFeed({ days, groupSlugs }) {
  const christmas = useChristmas() === 'on'
  const [selectedFilter, setFilter] = useState('all')
  const filter =
    selectedFilter === 'groups' && !groupSlugs.length ? 'all' : selectedFilter
  const counts = useMemo(() => {
    const out = {}
    for (const f of FILTERS)
      out[f.key] = filterAgenda(days, f.key, groupSlugs).reduce(
        (n, d) => n + d.items.length,
        0,
      )
    return out
  }, [days, groupSlugs])
  const shown = filterAgenda(days, filter, groupSlugs)
  const quietWeek = christmas && filter === 'all'
  const filters = FILTERS.filter(
    (f) => f.key !== 'groups' || groupSlugs.length > 0,
  )

  return (
    <section className="agendaFeed" aria-labelledby="agenda-title">
      <div className="agendaFeedHead">
        <FeedbackHeading
          id="agenda-title"
          className="agendaFeedTitle"
          title="Next 7 days"
        />
        <div
          className="agendaFilters"
          role="group"
          aria-label="Filter the week"
        >
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              className="agendaFilter"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              <span className="mono">{counts[f.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <Empty
          icon={CalendarOff}
          art={quietWeek && <SnowyLobster />}
          title={
            quietWeek
              ? 'A quiet week. Enjoy the break'
              : filter === 'all'
                ? 'Nothing scheduled in the next 7 days'
                : 'Nothing here'
          }
          body="Subscribe from Calendar so new calls show up automatically."
          cta={
            <A href="/calendar" className="btn btn-secondary">
              Open the calendar
            </A>
          }
        />
      ) : (
        <div className="agendaDays">
          {shown.map((day) => (
            <div
              key={day.key}
              className={`agendaDay${day.isToday ? ' is-today' : ''}`}
            >
              <div className="agendaDayLabel">
                <span className="agendaDayWeekday">{day.weekday}</span>
                <span className="agendaDayNumber">{day.dayNumber}</span>
                <span className="agendaDayRel">{day.relative}</span>
              </div>
              <ol className="agendaItems">
                {day.items.map((item) => (
                  <AgendaItem key={item.id} item={item} />
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
      {shown.length > 0 && (
        <A href="/calendar" className="agendaMore">
          Open the full calendar →
        </A>
      )}
    </section>
  )
}

function AgendaItem({ item }) {
  const at = fmtMoment(item.at)
  const isMeeting = item.kind === 'meeting'
  return (
    <li
      className={`agendaItem kind-${item.kind}${item.past ? ' is-past' : ''}`}
    >
      <span className="agendaDot" aria-hidden />
      <div className="agendaCard">
        <div className="agendaTime mono">
          {at.localTime}
          {!at.isUtc && <span>{at.utcTime} UTC</span>}
        </div>
        <div className="agendaCopy">
          <p className="agendaTags">
            <span className="agendaKind">{item.label}</span>
            {item.group && <span className="agendaGroup">{item.group}</span>}
            {item.past && <span className="agendaGroup">Done</span>}
          </p>
          <A href={item.href} className="agendaTitle">
            {item.title}
          </A>
        </div>
        <div className="agendaAction">
          {isMeeting ? (
            !item.past && (
              <AddToCalendar
                event={item.event}
                className="btn btn-secondary btn-sm"
              />
            )
          ) : (
            <A href={item.href} className="btn btn-secondary btn-sm">
              {item.kind === 'decision' ? 'Review' : 'Open'}
            </A>
          )}
        </div>
      </div>
    </li>
  )
}

/* ---------- SB66 and GYS panels ---------- */

function Sb66Panel({ now, submissions }) {
  const runway = sb66Runway({
    opensAt: SB66_OPENS_AT,
    now,
    submissions: submissions.data?.items || [],
  })
  const labelled = new Set(
    runway.ticks
      .filter((_, i, all) => i % Math.max(1, Math.ceil(all.length / 3)) === 1)
      .map((t) => t.key),
  )
  return (
    <section className="railPanel sb66Panel" aria-labelledby="sb66-title">
      <div className="railPanelHead">
        <FeedbackHeading id="sb66-title" title="SB66 · Bonn" />
        <span>7–17 June 2027</span>
      </div>
      <div className="sb66Count">
        <p className="sb66Days">
          {runway.days}
          <span> days</span>
        </p>
        <dl className="sb66Facts">
          <dt>Weeks left</dt>
          <dd className="mono">{runway.weeks}</dd>
          <dt>Since COP31</dt>
          <dd className="mono">{runway.pct}%</dd>
        </dl>
      </div>
      <div
        className="sb66Track"
        role="img"
        aria-label={`${runway.pct}% of the way from the close of COP31 to SB66`}
      >
        <div className="sb66Bar">
          <span className="sb66Fill" style={{ width: `${runway.pct}%` }} />
          {runway.ticks.map((t) => (
            <span
              key={t.key}
              className="sb66Tick"
              style={{ left: `${t.pct}%` }}
            />
          ))}
          <span className="sb66Now" style={{ left: `${runway.pct}%` }} />
        </div>
        <div className="sb66Scale mono" aria-hidden>
          <span style={{ left: 0 }}>22 Nov</span>
          {runway.ticks
            .filter((t) => labelled.has(t.key))
            .map((t) => (
              <span
                key={t.key}
                className="is-mid"
                style={{ left: `${t.pct}%` }}
              >
                {t.label}
              </span>
            ))}
          <span className="is-end">7 Jun</span>
        </div>
      </div>
      <div className="sb66Before">
        <p className="sb66BeforeHead">
          <strong>Closing before SB66</strong>
          <span className="mono">{runway.before.length} open</span>
        </p>
        {runway.before.length > 0 && (
          <ul>
            {runway.before.slice(0, 4).map((s) => {
              const at = fmtMoment(s.deadlineAt)
              return (
                <li key={s.slug}>
                  <span className="mono">{at.day.replace(/^\w+ /, '')}</span>
                  <A href={`/submissions/${s.slug}`}>
                    {s.wg?.name && !s.title.includes(s.wg.name)
                      ? `${s.wg.name} · `
                      : ''}
                    {s.title}
                  </A>
                </li>
              )
            })}
          </ul>
        )}
        {runway.before.length > 4 && (
          <A href="/submissions" className="sb66More">
            All {runway.before.length} calls before SB66
          </A>
        )}
      </div>
    </section>
  )
}

function GysPanel() {
  const g = GYS_COP31_OUTCOMES
  const cells = waffleCells(g.categories)
  return (
    <section className="railPanel gysPanel" aria-labelledby="gys-panel-title">
      <div>
        <p className="railEyebrow">
          Global Youth Statement · brief {g.updated}
        </p>
        <FeedbackHeading
          id="gys-panel-title"
          title="How COP31 treated our asks"
        >
          How COP31 treated our {g.total} asks
        </FeedbackHeading>
      </div>
      <div className="gysWaffleRow">
        <div
          className="gysWaffle"
          role="img"
          aria-label={g.categories
            .map((c) => `${c.count} ${c.label.toLowerCase()}`)
            .join(', ')}
        >
          {cells.map((c) => (
            <span key={c.key} className={`gysCell is-${c.category}`} />
          ))}
        </div>
        <ul className="gysLegend">
          {g.categories.map((c) => (
            <li key={c.key}>
              <span className={`gysCell is-${c.key}`} aria-hidden />
              <span>{c.label}</span>
              <strong className="mono">{c.count}</strong>
            </li>
          ))}
        </ul>
      </div>
      <p className="gysTakeaway">
        <strong>
          {g.landed} of {g.total}
        </strong>{' '}
        landed in adopted text. {g.nextStep}
      </p>
      <a href={g.href} target="_blank" rel="noreferrer" className="gysLink">
        Read the {g.total}-ask comparison
        <ArrowUpRight size={15} strokeWidth={2} aria-hidden />
      </a>
    </section>
  )
}

function ResponsibilitySection({ account }) {
  const access = account?.access || {}
  const teamRoles = access.teamRoles || account?.teamRoles || []
  const capabilities = access.capabilities || []
  const isAdmin = account?.role === 'admin'
  const responsibilities = [
    {
      href: '/cp',
      label: 'WG Contact Point',
      detail: 'Manage your working groups, calls, channels, and member access.',
      icon: Briefcase,
      visible:
        account?.isWgContact ||
        access.wgAssignments?.length > 0 ||
        access.manageAllWgs,
    },
    {
      href: '/focal',
      label: 'Global Focal Point',
      detail: 'Coordinate constituency-wide mandates and UNFCCC-facing work.',
      icon: Network,
      visible: isAdmin || account?.role === 'focal_point',
    },
    {
      href: '/account/agent',
      label: 'Connect an agent',
      detail: 'Mint a personal key so your AI agent can act as this mandate.',
      icon: Key,
      visible: shouldOfferAgentConnect(account),
    },
    {
      href: '/mail',
      label: 'Mail drafts',
      detail:
        'Write to your working group, or to the constituency when your mandate allows it.',
      icon: Mail,
      visible: shouldOfferMailDesk(account),
    },
    {
      href: '/team/membership',
      label: 'Membership Team',
      detail: 'Review membership and onboarding work.',
      icon: ClipboardCheck,
      visible: teamRoles.includes('membership_team'),
    },
    {
      href: '/team/gys',
      label: 'GYS Policy Team',
      detail: 'Coordinate Global Youth Statement drafting.',
      icon: PenTool,
      visible: canManageGys(account, { teamRoles }),
    },
    {
      href: '/staff/content',
      label: 'Content operations',
      detail: 'Draft, review, and publish Hub content.',
      icon: FilePenLine,
      visible:
        capabilities.includes('content.draft') ||
        capabilities.includes('content.review'),
    },
    {
      href: '/ngo',
      label: 'NGO workspace',
      detail: 'Manage organisation participation and representatives.',
      icon: Building2,
      visible: access.ngo || isAdmin || account?.role === 'ngo_admin',
    },
    {
      href: '/admin',
      label: 'Platform administration',
      detail: 'Manage system-wide access and operations.',
      icon: Shield,
      visible: isAdmin,
    },
  ].filter((item) => item.visible)

  if (!responsibilities.length) return null

  return (
    <Section label="Your responsibilities">
      <div className="roleHubGrid">
        {responsibilities.map(({ href, label, detail, icon: Icon }) => (
          <A key={href} href={href} className="card cardTight roleHubCard">
            <span className="iconTile" aria-hidden>
              <Icon size={20} strokeWidth={1.75} />
            </span>
            <span className="roleHubCopy">
              <strong>{label}</strong>
              <span className="meta">{detail}</span>
            </span>
            <ArrowUpRight size={17} strokeWidth={1.75} aria-hidden />
          </A>
        ))}
      </div>
    </Section>
  )
}

function WorkspaceSection({ groups, workspaces }) {
  return (
    <Section
      label="Your workspaces"
      action={
        <A href="/groups" className="metaMuted">
          Browse groups →
        </A>
      }
    >
      <Async query={workspaces} skeletons={2}>
        {(workspaceData) => (
          <Async query={groups} skeletons={2}>
            {(groupData) => {
              const progressBySlug = new Map(
                workspaceData.items.map((item) => [item.wg_slug, item]),
              )
              const joined = groupData.items.filter((group) =>
                progressBySlug.has(group.slug),
              )
              if (!joined.length) {
                return (
                  <Empty
                    icon={Users}
                    title="No group workspaces yet"
                    body="Choose a working group to open its member workspace."
                    cta={
                      <A href="/groups" className="btn btn-secondary">
                        Explore working groups
                      </A>
                    }
                  />
                )
              }
              return (
                <div className="dashboardCardGrid">
                  {joined.map((group) => {
                    const progress = progressBySlug.get(group.slug)
                    const ready = Boolean(
                      progress?.presentation_ok && progress?.rules_ok,
                    )
                    return (
                      <GroupCard
                        key={group.slug}
                        group={group}
                        href={`/workspace/${group.slug}`}
                        statusLabel={ready ? 'Workspace ready' : 'Finish setup'}
                        statusIcon={ready ? CircleCheck : Progress}
                        actionLabel={
                          ready ? 'Open workspace' : 'Continue setup'
                        }
                      />
                    )
                  })}
                </div>
              )
            }}
          </Async>
        )}
      </Async>
    </Section>
  )
}
