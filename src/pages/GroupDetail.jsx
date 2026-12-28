import { useApi } from '../lib/api.js'
import { A, Async, Section, Empty, PageHeader } from '../components/ui.jsx'
import { GroupSpaceBar } from '../components/GroupSpaceBar.jsx'
import { EventCard, PersonCard, SubmissionCard } from '../components/cards.jsx'
import { CopyFeedButton } from '../components/Subscribe.jsx'
import { ExternalResourceRow } from '../components/DestinationLink.jsx'
import { AgricultureGroupPanel } from '../components/AgricultureGroupPanel.jsx'
import { GroupPolicies } from '../components/GroupPolicies.jsx'
import { EnergyGroupPanel } from '../components/EnergyGroupPanel.jsx'
import { EnergyGroupHero } from '../components/EnergyGroupHero.jsx'
import {
  AdaptationGroupHero,
  AdaptationGroupPanel,
} from '../components/AdaptationGroupPanel.jsx'
import {
  GroupAnnouncements,
  GroupBrandHeader,
} from '../components/GroupJoin.jsx'
import { CoyOrganizerTools } from '../components/CoyOrganizerTools.jsx'
import { Coy21Card, CoyAbout, CoyGetInvolved } from '../components/CoyAbout.jsx'
import { CoyNotices } from '../components/CoyNotices.jsx'
import { GroupNextStep } from '../components/GroupNextStep.jsx'
import { GroupContactPoints } from '../components/GroupContactPoints.jsx'
import { GroupBriefingOverview } from '../components/GroupBriefingOverview.jsx'
import { MandateAccessRequests } from '../features/wg-contact/MandateAccessRequests.jsx'
import {
  WORKING_GROUP_SLUGS,
  workingGroupLabel,
  workingGroupTopic,
} from '../../shared/workingGroups.js'
import {
  groupResourcesByCategory,
  isPublicGroupResource,
} from '../../shared/resourceCategories.js'
import {
  TbArrowRight as ArrowRight,
  TbBell as Bell,
  TbBook2 as Book,
  TbCalendarEvent as CalendarEvent,
  TbFiles as Files,
  TbFlag as Flag,
  TbLock as Lock,
  TbMessages as Messages,
  TbTag as Tag,
  TbUsersPlus as UsersPlus,
} from 'react-icons/tb'

const RESOURCE_CATEGORY_ICONS = {
  join: UsersPlus,
  channels: Messages,
  workspace: Files,
  reference: Book,
}

const PUBLIC_RESOURCE_LABELS = {
  channels: 'Social media',
  reference: 'Open resources',
}

// Contact Points are shown at the top of the page (GroupContactPoints); this
// section lists the other members who chose to publish their profile.
function GroupCommunity({ people }) {
  if (!people.length) return null
  return (
    <Section label="People in this group">
      <p className="meta groupPeopleNote">
        Members shown here have chosen to publish their profile. Group
        membership and roles update from the workspace automatically.
      </p>
      <div className="peopleGrid groupPeopleGrid">
        {people.map((person) => (
          <PersonCard key={person.id} person={person} />
        ))}
      </div>
    </Section>
  )
}

export function GroupResourceGroups({ slug, resources, locked }) {
  const categories = groupResourcesByCategory(resources)
  const publicCategories = groupResourcesByCategory(
    resources.filter(isPublicGroupResource),
  )
  const columns = [locked ? publicCategories : categories].filter(
    (column) => column.length,
  )
  const itemCount = columns.length + (locked ? 1 : 0)
  const className = `groupResourceGroups${itemCount === 1 ? ' isSingle' : ''}`

  return (
    <div className={className}>
      {columns.map((column, columnIndex) => (
        <div className="groupResourceColumn" key={columnIndex}>
          {column.map((category) => {
            const headingId = `resource-group-${slug}-${category.key}`
            const CategoryIcon = RESOURCE_CATEGORY_ICONS[category.key]
            return (
              <section
                className="groupResourceGroup"
                aria-labelledby={headingId}
                key={category.key}
              >
                <h3 className="groupResourceGroupTitle" id={headingId}>
                  <CategoryIcon size={16} strokeWidth={1.75} aria-hidden />
                  {locked
                    ? PUBLIC_RESOURCE_LABELS[category.key] || category.label
                    : category.label}
                </h3>
                <div className="resourceList groupResourceList">
                  {category.resources.map((resource) => (
                    <ExternalResourceRow
                      key={resource.url}
                      href={resource.url}
                      label={resource.label}
                    />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      ))}
      {locked && (
        <Empty
          icon={Lock}
          title="Member resources"
          body="Unlock the workspace to see join links, member channels, and working files."
          cta={
            <A href={`/workspace/${slug}`} className="btn btn-secondary btn-sm">
              Unlock to see
              <ArrowRight size={17} strokeWidth={1.75} aria-hidden />
            </A>
          }
        />
      )}
    </div>
  )
}

function buildGroupAnchors(group, people) {
  if (!group) return []
  const anchors = [{ id: 'wg-contact', label: 'Contact points' }]
  if (group.announcements?.length > 0) {
    anchors.push({
      id: 'wg-announcements',
      label: 'Announcements',
      count: group.announcements.length,
    })
  }
  if (group.taskForces?.length > 0) {
    anchors.push({
      id: 'wg-task-forces',
      label: 'Task forces',
      count: group.taskForces.length,
    })
  }
  // Only link to sections the page is showing.
  if (people.length > 0) anchors.push({ id: 'wg-people', label: 'People' })
  anchors.push({
    id: 'wg-meetings',
    label: 'Meetings',
    count: group.events?.length || 0,
  })
  if (group.submissions?.length > 0) {
    anchors.push({
      id: 'wg-submissions',
      label: 'Submissions',
      count: group.submissions.length,
    })
  }
  if (group.resources?.length > 0 || group.workspaceResourcesLocked) {
    anchors.push({ id: 'wg-resources', label: 'Resources' })
  }
  return anchors
}

function GroupMetaStrip({ group }) {
  const topic = workingGroupTopic(group.slug)
  const taskForceCount = group.taskForces?.length || 0
  const eventCount = group.events?.length || 0
  if (!topic && !group.cadenceNote && !taskForceCount && !eventCount) {
    return null
  }
  return (
    <div className="wgDetailMeta" aria-label="Group overview facts">
      {topic && (
        <span className="wgDetailMetaItem">
          <Tag size={15} strokeWidth={1.75} aria-hidden />
          <span>{topic.label}</span>
        </span>
      )}
      {group.cadenceNote && (
        <span className="wgDetailMetaItem">
          <CalendarEvent size={15} strokeWidth={1.75} aria-hidden />
          <span>{group.cadenceNote}</span>
        </span>
      )}
      {taskForceCount > 0 && (
        <span className="wgDetailMetaItem">
          <Flag size={15} strokeWidth={1.75} aria-hidden />
          <span className="wgDetailMetaNum">
            {taskForceCount}{' '}
            {taskForceCount === 1 ? 'task force' : 'task forces'}
          </span>
        </span>
      )}
      {eventCount > 0 && (
        <span className="wgDetailMetaItem">
          <CalendarEvent size={15} strokeWidth={1.75} aria-hidden />
          <span className="wgDetailMetaNum">
            {eventCount} upcoming {eventCount === 1 ? 'call' : 'calls'}
          </span>
        </span>
      )}
    </div>
  )
}

function GroupHeader({ group }) {
  // Energy and Adaptation introduce themselves, with their own next step.
  if (group.slug === 'energy') {
    return (
      <EnergyGroupHero group={group} unlocked={group.introductionComplete} />
    )
  }
  if (group.slug === 'adaptation') {
    return (
      <AdaptationGroupHero
        group={group}
        unlocked={group.introductionComplete}
      />
    )
  }
  return (
    <>
      {group.logo ? (
        <GroupBrandHeader group={group} />
      ) : (
        <PageHeader title={group.name} description={group.focusLine} />
      )}
      <GroupMetaStrip group={group} />
      <GroupNextStep group={group} />
    </>
  )
}

function GroupResources({ group }) {
  return (
    <div id="wg-resources" className="wgAnchorSection">
      <section
        className="section groupResourcesSection"
        aria-labelledby={`group-resources-${group.slug}`}
      >
        <h2 className="groupLinksTitle" id={`group-resources-${group.slug}`}>
          Links and resources
        </h2>
        <GroupResourceGroups
          slug={group.slug}
          resources={group.resources || []}
          locked={Boolean(group.workspaceResourcesLocked)}
        />
      </section>
    </div>
  )
}

export function GroupDetail({ slug }) {
  const query = useApi(`/groups/${slug}`)
  const peopleQuery = useApi(
    `/member/people?workingGroup=${encodeURIComponent(slug)}&workingGroupRole=participant&pageSize=6`,
    [slug],
  )
  const groupData = query.data
  const people = peopleQuery.data?.items || []
  return (
    <div className="detailPage wgDetailPage">
      <GroupSpaceBar
        slug={slug}
        group={groupData}
        activeTab="overview"
        unlocked={Boolean(groupData?.introductionComplete)}
        anchors={buildGroupAnchors(groupData, people)}
      >
        {groupData ? (
          <GroupHeader group={groupData} />
        ) : query.loading && WORKING_GROUP_SLUGS.has(slug) ? (
          <PageHeader title={workingGroupLabel(slug)} />
        ) : null}
      </GroupSpaceBar>
      <Async query={query}>
        {(g) => {
          const hasResources =
            g.resources?.length > 0 || g.workspaceResourcesLocked
          // With no news to show, links take the wide column instead of
          // leaving it empty.
          const quiet = !(
            g.announcements?.length ||
            g.events?.length ||
            g.submissions?.length ||
            g.taskForces?.length ||
            people.length ||
            ['energy', 'adaptation', 'agriculture', 'coy'].includes(g.slug)
          )
          return (
            <>
              <div className="groupDashboard">
                <aside className="groupSide" aria-label="Contacts and access">
                  <GroupContactPoints slug={g.slug} groupName={g.name} />
                  <MandateAccessRequests />

                  {hasResources && !quiet && <GroupResources group={g} />}
                  <GroupPolicies slug={g.slug} />
                </aside>
                <div className="groupMain">
                  <GroupBriefingOverview slug={g.slug} />

                  {g.announcements?.length > 0 && (
                    <div id="wg-announcements" className="wgAnchorSection">
                      <Section label="Announcements">
                        <GroupAnnouncements items={g.announcements} />
                      </Section>
                    </div>
                  )}

                  <div id="wg-meetings" className="wgAnchorSection">
                    <Section
                      label="Upcoming meetings"
                      action={
                        <CopyFeedButton
                          path={`/ics/wg/${g.slug}.ics`}
                          label="Copy calendar link"
                          className="btn btn-ghost btn-sm"
                        />
                      }
                    >
                      {g.events?.length ? (
                        <div className="cardGrid groupActivityGrid">
                          {g.events.map((e) => (
                            <EventCard key={e.slug} event={e} />
                          ))}
                        </div>
                      ) : (
                        <p className="meta wgQuietNote">
                          No meetings scheduled. Add the calendar link to your
                          own calendar to get the next one, or{' '}
                          <a href="#wg-contact" className="inlineLink">
                            see who to contact
                          </a>
                          .
                        </p>
                      )}
                    </Section>
                  </div>

                  {g.submissions?.length > 0 && (
                    <div id="wg-submissions" className="wgAnchorSection">
                      <Section label="Open submissions">
                        <div className="cardGrid groupActivityGrid">
                          {g.submissions.map((s) => (
                            <SubmissionCard key={s.slug} sub={s} />
                          ))}
                        </div>
                      </Section>
                    </div>
                  )}

                  {g.taskForces?.length > 0 && (
                    <div id="wg-task-forces" className="wgAnchorSection">
                      <Section label="Task forces">
                        <div className="cardGrid groupActivityGrid">
                          {g.taskForces.map((force) => (
                            <A
                              key={force.slug}
                              href={`/groups/${g.slug}/${force.slug}`}
                              className="card cardTight entityCard"
                            >
                              <h3>{force.name}</h3>
                              {force.purpose && (
                                <p className="meta">{force.purpose}</p>
                              )}
                            </A>
                          ))}
                        </div>
                      </Section>
                    </div>
                  )}

                  {quiet && hasResources && <GroupResources group={g} />}

                  <div id="wg-people" className="wgAnchorSection">
                    <GroupCommunity people={people} />
                  </div>

                  {g.slug === 'agriculture' ? <AgricultureGroupPanel /> : null}
                  {g.slug === 'energy' ? <EnergyGroupPanel /> : null}
                  {g.slug === 'adaptation' ? <AdaptationGroupPanel /> : null}

                  {g.slug === 'coy' && (
                    <>
                      <CoyAbout />
                      <Coy21Card />
                    </>
                  )}

                  {g.slug === 'coy' && (
                    <>
                      <section
                        className="card groupOverview"
                        aria-label="COY live alerts"
                      >
                        <div className="groupOverviewCopy">
                          <h2>Session alerts</h2>
                          <p className="metaMuted detailHelp">
                            Turn on device banners so COY organisers can reach
                            you about notices and session changes — higher
                            signal than email or WhatsApp for urgent pings.
                          </p>
                        </div>
                        <div className="detailActions groupOverviewActions">
                          <A href="/profile#alerts" className="btn btn-primary">
                            <Bell size={18} strokeWidth={1.75} aria-hidden />
                            Turn on alerts
                          </A>
                          <a
                            href="/guides/coy-notifications.html"
                            className="btn btn-secondary"
                          >
                            Watch how-to
                          </a>
                          <A
                            href="/coys/coy21"
                            className="btn btn-ghost btn-sm"
                          >
                            COY21 tracker
                            <ArrowRight
                              size={17}
                              strokeWidth={1.75}
                              aria-hidden
                            />
                          </A>
                        </div>
                      </section>

                      <Section label="Get involved">
                        <CoyGetInvolved />
                      </Section>

                      <Section label="COY notices">
                        <CoyNotices />
                      </Section>

                      <CoyOrganizerTools />
                    </>
                  )}
                </div>
              </div>
            </>
          )
        }}
      </Async>
    </div>
  )
}
