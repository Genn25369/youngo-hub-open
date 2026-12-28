import { FeedbackHeading } from '../components/FeedbackButton.jsx'
import { PageSectionNav } from '../components/PageSectionNav.jsx'
import { useState } from 'react'
import { useApi } from '../lib/api.js'
import { usePath } from '../lib/router.js'
import { Async, Empty, FilterPill, PageHeader } from '../components/ui.jsx'
import {
  GroupSort,
  OperationalTeamCard,
  TopicRow,
  WorkingGroupCard,
  YourGroupCard,
} from '../components/WorkingGroupCards.jsx'
import {
  TbCloud as CloudSun,
  TbSchool as GraduationCap,
  TbUsersGroup as GroupsIcon,
  TbHeartHandshake as HeartHandshake,
  TbLeaf as Leaf,
  TbSearch as Search,
  TbShieldCheck as ShieldCheck,
  TbTags as Tags,
  TbTool as TeamsIcon,
  TbUsers as Users,
  TbBolt as Zap,
} from 'react-icons/tb'
import { WORKING_GROUP_TOPICS } from '../../shared/workingGroups.js'
import {
  activeFilterCount,
  matchesFilters,
  toggleFilter,
} from '../lib/filterState.js'
import { arrangeGroupDirectory } from '../lib/groupDirectory.js'

const TOPIC_ICONS = {
  'climate-action': CloudSun,
  'nature-food': Leaf,
  'people-rights': HeartHandshake,
  'economy-technology': Zap,
  'participation-learning': GraduationCap,
  'governance-integrity': ShieldCheck,
}

function DirectorySection({ id, title, count, lead, action, children }) {
  return (
    <section className="wgSection" aria-labelledby={id}>
      <div className="wgSectionBar">
        <FeedbackHeading id={id} className="wgSectionHead" title={title}>
          {title}
          <span className="wgSectionCount">{count}</span>
        </FeedbackHeading>
        {action}
      </div>
      {lead && <p className="wgSectionLead">{lead}</p>}
      {children}
    </section>
  )
}

/** /groups lists working groups; /groups/teams lists operational teams. */
export function Groups() {
  const teamsView = usePath().startsWith('/groups/teams')
  const [search, setSearch] = useState('')
  const [topics, setTopics] = useState({})
  const [sort, setSort] = useState('activity')
  const query = useApi('/groups')
  // "Your groups" lists the groups the member actually joined, not the
  // working-group interests that registration used to collect.
  const workspaces = useApi('/member/workspace')
  const mine = new Set(
    (workspaces.data?.items || [])
      .filter((item) => item.status !== 'rejected')
      .map((item) => item.wg_slug),
  )
  const filtering = !teamsView && activeFilterCount(topics) > 0

  return (
    <div className="groupsCatalogue">
      <PageHeader
        icon={teamsView ? TeamsIcon : GroupsIcon}
        title={teamsView ? 'Operational teams' : 'WGs'}
        description={
          teamsView
            ? 'Teams that run YOUNGO’s processes and gatherings, rather than follow one negotiation topic.'
            : 'Find a group for the topic you care about and see what’s coming up.'
        }
      >
        <PageSectionNav section="groups" />
      </PageHeader>
      <Async
        query={query}
        empty={(d) =>
          d.items.length === 0 && !teamsView ? (
            <Empty icon={Users} title="No working groups yet" />
          ) : null
        }
      >
        {(data) => {
          const bySlug = new Map(data.items.map((g) => [g.slug, g]))
          const { searching, yours, groups, quiet, teams, teamsFirst } =
            arrangeGroupDirectory({
              items: data.items,
              search,
              sort,
              mine,
              matchesTopic: filtering
                ? (topic) => matchesFilters(topic, topics)
                : null,
            })
          const showTeams = teams.length > 0 && (teamsView || searching)
          const showGroups = !teamsView || searching

          const renderGroups = (list) => (
            <div className="wgGrid">
              {list.map((group) => (
                <WorkingGroupCard
                  key={group.slug}
                  group={group}
                  mine={mine.has(group.slug)}
                  showTopic
                />
              ))}
            </div>
          )
          const teamGrid = (
            <div className="wgGrid">
              {teams.map((team) => (
                <OperationalTeamCard
                  key={team.key}
                  team={team}
                  group={team.slug ? bySlug.get(team.slug) : null}
                />
              ))}
            </div>
          )
          const teamSection =
            showTeams &&
            (searching ? (
              <DirectorySection
                key="teams"
                id="wg-operational"
                title="Operational teams"
                count={teams.length}
              >
                {teamGrid}
              </DirectorySection>
            ) : (
              <div key="teams">{teamGrid}</div>
            ))
          const groupSection = showGroups && groups.length > 0 && (
            <DirectorySection
              key="groups"
              id="wg-active"
              title="Working groups"
              count={groups.length}
              action={<GroupSort sort={sort} onChange={setSort} />}
            >
              {renderGroups(groups)}
            </DirectorySection>
          )
          const nothing =
            !showTeams &&
            (!showGroups || (groups.length === 0 && yours.length === 0))

          return (
            <>
              <div className="wgTools">
                <label className="searchInputWrap">
                  <span className="srOnly">
                    Search working groups and operational teams
                  </span>
                  <Search size={18} strokeWidth={1.75} aria-hidden />
                  <input
                    className="input"
                    type="search"
                    placeholder="Search groups and teams"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </label>
                {!teamsView && (
                  <TopicRow>
                    <FilterPill
                      active={!filtering}
                      icon={Tags}
                      onClick={() => setTopics({})}
                    >
                      All topics
                    </FilterPill>
                    {WORKING_GROUP_TOPICS.map((item) => (
                      <FilterPill
                        key={item.key}
                        state={topics[item.key] || 'neutral'}
                        icon={TOPIC_ICONS[item.key]}
                        onClick={() =>
                          setTopics((current) =>
                            toggleFilter(current, item.key),
                          )
                        }
                      >
                        {item.label}
                      </FilterPill>
                    ))}
                  </TopicRow>
                )}
              </div>

              {showGroups && yours.length > 0 && (
                <DirectorySection
                  id="wg-yours"
                  title="Your groups"
                  count={yours.length}
                >
                  <div className="wgYoursGrid">
                    {yours.map((group) => (
                      <YourGroupCard key={group.slug} group={group} />
                    ))}
                  </div>
                </DirectorySection>
              )}

              {teamsView || teamsFirst
                ? [teamSection, groupSection]
                : [groupSection, teamSection]}

              {showGroups && quiet.length > 0 && (
                <DirectorySection
                  id="wg-quiet"
                  title="No recent activity"
                  count={quiet.length}
                  lead="Nothing posted on the Hub in the last two months. Open a group to see how to take part."
                >
                  {renderGroups(quiet)}
                </DirectorySection>
              )}

              {nothing && (
                <Empty
                  icon={Search}
                  title="No groups or teams match"
                  cta={
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setSearch('')
                        setTopics({})
                      }}
                    >
                      Show everything
                    </button>
                  }
                />
              )}
            </>
          )
        }}
      </Async>
    </div>
  )
}
