import { useEffect, useRef, useState } from 'react'
import { A, FilterChip } from './ui.jsx'
import { GroupLogo } from './GroupJoin.jsx'
import { workingGroupIcon } from '../lib/workingGroupIcons.js'
import { workingGroupTopic } from '../../shared/workingGroups.js'
import {
  formatGroupActivity,
  formatUpcomingSubmission,
} from '../../shared/groupActivity.js'
import {
  TbActivity as Activity,
  TbArrowRight as ArrowRight,
  TbArrowUpRight as ArrowUpRight,
  TbBellRinging as BellRinging,
  TbCalendarEvent as CalendarEvent,
  TbChevronRight as ChevronRight,
  TbFileDescription as FileDescription,
  TbFlag as Flag,
  TbSpeakerphone as Speakerphone,
  TbStar as Star,
  TbUsers as Users,
} from 'react-icons/tb'

const ACTIVITY_ICONS = {
  announcement: Speakerphone,
  submission_notification: BellRinging,
  upcoming_submission: FileDescription,
  submission: FileDescription,
  event: CalendarEvent,
  upcoming_event: CalendarEvent,
  activity: Activity,
}

/** A scrolling chip row that fades at the right edge until you reach the end. */
export function TopicRow({ children }) {
  const ref = useRef(null)
  const [atEnd, setAtEnd] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node) return undefined
    const update = () =>
      setAtEnd(node.scrollLeft + node.clientWidth >= node.scrollWidth - 4)
    update()
    node.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      node.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  return (
    <div
      ref={ref}
      className="wgTopicRow"
      data-at-end={atEnd}
      role="group"
      aria-label="Filter by topic"
    >
      {children}
    </div>
  )
}

/** Orders the list it sits above. */
export function GroupSort({ sort, onChange }) {
  return (
    <label className="wgSort">
      <span className="srOnly">Sort working groups</span>
      <select
        className="input"
        value={sort}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="activity">Most active</option>
        <option value="name">A to Z</option>
      </select>
    </label>
  )
}

function Mark({ group, icon: Icon }) {
  return (
    <span className="wgCardMark" aria-hidden={group?.logo ? undefined : true}>
      {group?.logo ? (
        <GroupLogo group={group} size="sm" />
      ) : (
        <Icon size={20} strokeWidth={1.75} aria-hidden />
      )}
    </span>
  )
}

/** Quick-access launchpad card for a member's pinned working groups. */
export function YourGroupCard({ group }) {
  const topic = workingGroupTopic(group.slug)
  const activitySummary = formatGroupActivity(group.activity)
  const ActivityIcon = activitySummary
    ? ACTIVITY_ICONS[activitySummary.kind] || Activity
    : null
  return (
    <article className="card wgCard wgYoursCard">
      <A
        href={`/groups/${group.slug}`}
        className="wgCardLink"
        aria-label={`Open ${group.name}`}
      />
      <div className="wgCardHead">
        <Mark group={group} icon={workingGroupIcon(group.slug)} />
        <div className="wgYoursTitleWrap">
          <h3>{group.name}</h3>
          {topic && <p className="wgYoursTopic">{topic.label}</p>}
        </div>
        <ChevronRight
          className="wgCardGo"
          size={18}
          strokeWidth={1.75}
          aria-hidden
        />
      </div>
      <div className="wgYoursFoot">
        {activitySummary ? (
          <span className="wgCardDetail wgCardActivity">
            <ActivityIcon size={14} strokeWidth={1.75} aria-hidden />
            <span>{activitySummary.label}</span>
          </span>
        ) : (
          <span className="wgCardDetail">
            {group.cadenceNote ? (
              <>
                <CalendarEvent size={14} strokeWidth={1.75} aria-hidden />
                <span>{group.cadenceNote}</span>
              </>
            ) : (
              <span>Overview & member workspace</span>
            )}
          </span>
        )}
        <A
          href={`/workspace/${group.slug}`}
          className="btn btn-secondary btn-sm wgYoursWorkspace"
        >
          <span>Workspace</span>
          <ArrowRight size={15} strokeWidth={1.75} aria-hidden />
        </A>
      </div>
    </article>
  )
}

/** One thematic working group: full width on a phone, a fixed compact height. */
export function WorkingGroupCard({ group, mine = false, showTopic = false }) {
  // Only a group's own published form. Other join links open after its intro.
  const joinUrl = group.join?.url
  const taskForceCount = group.taskForces?.length || 0
  const topic = showTopic ? workingGroupTopic(group.slug) : null
  const activitySummary = formatGroupActivity(group.activity)
  const ActivityIcon = activitySummary
    ? ACTIVITY_ICONS[activitySummary.kind] || Activity
    : null
  const upcomingSub =
    activitySummary?.kind !== 'upcoming_submission'
      ? formatUpcomingSubmission(group.activity)
      : null
  const hasDetails = Boolean(
    activitySummary || upcomingSub || group.cadenceNote || taskForceCount > 0,
  )
  return (
    <article className="card wgCard" data-mine={mine || undefined}>
      <A
        href={`/groups/${group.slug}`}
        className="wgCardLink"
        aria-label={`Open ${group.name}`}
      />
      <div className="wgCardHead">
        <Mark group={group} icon={workingGroupIcon(group.slug)} />
        {topic ? (
          <div className="wgCardTitleWrap">
            <h3>{group.name}</h3>
            <p className="wgCardTopic">{topic.label}</p>
          </div>
        ) : (
          <h3>{group.name}</h3>
        )}
        <ChevronRight
          className="wgCardGo"
          size={18}
          strokeWidth={1.75}
          aria-hidden
        />
      </div>
      <p className="wgCardFocus">
        {group.focusLine || 'Open the group to see how to take part.'}
      </p>
      {hasDetails && (
        <div className="wgCardDetails">
          {activitySummary && (
            <span className="wgCardDetail wgCardActivity">
              <ActivityIcon size={14} strokeWidth={1.75} aria-hidden />
              <span>{activitySummary.label}</span>
            </span>
          )}
          {upcomingSub && (
            <span className="wgCardDetail wgCardDeadline">
              <FileDescription size={14} strokeWidth={1.75} aria-hidden />
              <span>{upcomingSub.label}</span>
            </span>
          )}
          {group.cadenceNote && (
            <span className="wgCardDetail">
              <CalendarEvent size={14} strokeWidth={1.75} aria-hidden />
              <span>{group.cadenceNote}</span>
            </span>
          )}
          {taskForceCount > 0 && (
            <span className="wgCardDetail wgCardDetailNum">
              <Flag size={14} strokeWidth={1.75} aria-hidden />
              <span>
                {taskForceCount}{' '}
                {taskForceCount === 1 ? 'task force' : 'task forces'}
              </span>
            </span>
          )}
        </div>
      )}
      {(mine || joinUrl) && (
        <div className="wgCardMeta">
          {mine && (
            <FilterChip tone="accent" icon={Star}>
              Your group
            </FilterChip>
          )}
          {joinUrl && (
            <a
              className="btn btn-secondary btn-sm wgCardJoin"
              href={joinUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`Join ${group.name} (opens a form)`}
            >
              Join
              <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden />
            </a>
          )}
        </div>
      )}
    </article>
  )
}

function TeamLink({ link }) {
  const external = /^https?:/.test(link.href)
  const body = (
    <>
      {link.label}
      <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden />
    </>
  )
  return external ? (
    <a
      className="btn btn-secondary btn-sm"
      href={link.href}
      target="_blank"
      rel="noreferrer"
    >
      {body}
    </a>
  ) : (
    <A className="btn btn-secondary btn-sm" href={link.href}>
      {body}
    </A>
  )
}

/**
 * An operational team (Policy Team, Communications, COYs). Contact points are
 * only shown when the repo names a place to find them; otherwise they read TBC.
 */
export function OperationalTeamCard({ team, group, publicView = false }) {
  const links = publicView ? team.publicLinks : team.links
  const Icon = workingGroupIcon(team.slug || team.key)
  return (
    <article className="card wgCard wgCardTeam">
      <div className="wgCardHead">
        <Mark group={team.logo ? team : group} icon={Icon} />
        <h3>{team.name}</h3>
      </div>
      <p className="wgCardFocus">{team.summary}</p>
      {!publicView && (
        <p className="wgCardContact">
          <Users size={15} strokeWidth={1.75} aria-hidden />
          {team.contact ? (
            <span>
              Contact:{' '}
              <A href={team.contact.href} className="inlineLink">
                {team.contact.label}
              </A>
            </span>
          ) : (
            <span>
              Contact point: <strong>TBC</strong>
            </span>
          )}
        </p>
      )}
      {links?.length > 0 && (
        <div className="wgCardActions">
          {links.map((link) => (
            <TeamLink key={link.href} link={link} />
          ))}
        </div>
      )}
    </article>
  )
}
