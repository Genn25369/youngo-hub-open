import { useState } from 'react'
import {
  TbBolt as Zap,
  TbChevronRight as ChevronRight,
  TbCloud as CloudSun,
  TbHeartHandshake as HeartHandshake,
  TbLeaf as Leaf,
  TbSchool as GraduationCap,
  TbSearch as Search,
  TbShieldCheck as ShieldCheck,
  TbTags as Tags,
  TbUsers as Users,
} from 'react-icons/tb'
import { A, Async, Empty, FilterPill } from '../../components/ui.jsx'
import { useApi } from '../../lib/api.js'
import { usePath } from '../../lib/router.js'
import { arrangeGroupDirectory } from '../../lib/groupDirectory.js'
import { GroupLogo } from '../../components/GroupJoin.jsx'
import { workingGroupIcon } from '../../lib/workingGroupIcons.js'
import {
  GroupSort,
  OperationalTeamCard,
  TopicRow,
} from '../../components/WorkingGroupCards.jsx'
import { WORKING_GROUP_TOPICS } from '../../../shared/workingGroups.js'
import { formatGroupActivity } from '../../../shared/groupActivity.js'

const TOPIC_ICONS = {
  'climate-action': CloudSun,
  'nature-food': Leaf,
  'people-rights': HeartHandshake,
  'economy-technology': Zap,
  'participation-learning': GraduationCap,
  'governance-integrity': ShieldCheck,
}

const VIEWS = [
  { href: '/about/working-groups', label: 'Working groups' },
  { href: '/about/working-groups/teams', label: 'Operational teams' },
]

/** Working groups, with operational teams at /about/working-groups/teams. */
export function SiteWorkingGroups() {
  const teamsView = usePath().startsWith('/about/working-groups/teams')
  const [search, setSearch] = useState('')
  const [selectedTopic, setSelectedTopic] = useState('all')
  const [sort, setSort] = useState('activity')
  const query = useApi('/groups')

  return (
    <div className="siteMain">
      <header className="sitePageHeader">
        <p className="pageEyebrow">The policy work of the constituency</p>
        <h1>{teamsView ? 'Operational teams' : 'Working groups'}</h1>
        <p className="sitePageLead">
          {teamsView
            ? 'Operational teams run YOUNGO’s processes and gatherings rather than follow one negotiation topic.'
            : 'YOUNGO’s working groups focus on different aspects of the UNFCCC negotiations and beyond. Active Constituency Work members can join through an expression of interest. Proposals for new working groups follow YOUNGO’s governance and decision-making process.'}
        </p>
        <nav className="pageSectionNav" aria-label="Groups and teams">
          {VIEWS.map((view, index) => {
            const current = teamsView === (index === 1)
            return (
              <A
                key={view.href}
                href={view.href}
                className={`pageSectionLink ${current ? 'active' : ''}`}
                aria-current={current ? 'page' : undefined}
              >
                {view.label}
              </A>
            )
          })}
        </nav>
      </header>

      <Async
        query={query}
        empty={(data) =>
          data.items.length === 0 && !teamsView ? (
            <Empty
              icon={Users}
              title="Working groups are listed on request"
              body="The public list is maintained by the constituency. Members see the full directory in the Hub."
            />
          ) : null
        }
      >
        {(data) => {
          const bySlug = new Map(data.items.map((g) => [g.slug, g]))
          const { searching, groups, quiet, teams, teamsFirst } =
            arrangeGroupDirectory({
              items: data.items,
              search,
              sort,
              searchTags: true,
              matchesTopic:
                teamsView || selectedTopic === 'all'
                  ? null
                  : (topic) => topic === selectedTopic,
            })
          const showTeams = teams.length > 0 && (teamsView || searching)
          const showGroups = !teamsView || searching

          const renderGroupCard = (group) => {
            const GroupIcon = workingGroupIcon(group.slug)
            const activitySummary = formatGroupActivity(group.activity)
            return (
              <article key={group.slug} className="card siteWgCard">
                {group.logo ? (
                  <GroupLogo group={group} className="siteWgLogo" />
                ) : (
                  <span className="siteWgMonogram" aria-hidden>
                    <GroupIcon size={22} strokeWidth={1.75} />
                  </span>
                )}
                <div>
                  <h3>{group.name}</h3>
                  {activitySummary && (
                    <p className="siteWgActivity">{activitySummary.label}</p>
                  )}
                  {group.focusLine && <p className="meta">{group.focusLine}</p>}
                  {group.tags?.length > 0 && (
                    <ul
                      className="siteWgTags"
                      aria-label={`${group.name} topics`}
                    >
                      {group.tags.slice(0, 3).map((tag) => (
                        <li key={tag} className="chip chip-neutral">
                          {tag}
                        </li>
                      ))}
                    </ul>
                  )}
                  {group.join?.url && (
                    <div className="siteWgJoin">
                      <a
                        className="btn btn-primary btn-sm"
                        href={group.join.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {group.join.label}
                      </a>
                      {group.join.prerequisite?.href && (
                        <p className="metaMuted">
                          Not yet a YOUNGO member?{' '}
                          <A
                            href={group.join.prerequisite.href}
                            className="inlineLink"
                          >
                            Join the YOUNGO Hub first
                          </A>
                          .
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </article>
            )
          }

          const teamSection = showTeams && (
            <section
              key="teams"
              className="siteSection"
              aria-label="Operational teams"
            >
              {searching && <h2 id="operational-teams">Operational teams</h2>}
              <div className="wgGrid">
                {teams.map((team) => (
                  <OperationalTeamCard
                    key={team.key}
                    team={team}
                    group={team.slug ? bySlug.get(team.slug) : null}
                    publicView
                  />
                ))}
              </div>
            </section>
          )
          const groupSection = showGroups && groups.length > 0 && (
            <section
              key="groups"
              className="siteSection"
              aria-labelledby="wg-active"
            >
              <div className="wgSectionBar">
                <h2 id="wg-active">Working groups</h2>
                <GroupSort sort={sort} onChange={setSort} />
              </div>
              <div className="cardGrid">{groups.map(renderGroupCard)}</div>
            </section>
          )

          return (
            <>
              <div className="wgTools siteWgTools">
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
                      active={selectedTopic === 'all'}
                      icon={Tags}
                      onClick={() => setSelectedTopic('all')}
                    >
                      All topics
                    </FilterPill>
                    {WORKING_GROUP_TOPICS.map((item) => (
                      <FilterPill
                        key={item.key}
                        active={selectedTopic === item.key}
                        icon={TOPIC_ICONS[item.key]}
                        onClick={() =>
                          setSelectedTopic((current) =>
                            current === item.key ? 'all' : item.key,
                          )
                        }
                      >
                        {item.label}
                      </FilterPill>
                    ))}
                  </TopicRow>
                )}
              </div>

              {teamsView || teamsFirst
                ? [teamSection, groupSection]
                : [groupSection, teamSection]}

              {showGroups && quiet.length > 0 && (
                <section className="siteSection" aria-labelledby="wg-quiet">
                  <h2 id="wg-quiet">No recent activity</h2>
                  <p className="meta">
                    Nothing public on the Hub in the last two months.
                  </p>
                  <div className="cardGrid">{quiet.map(renderGroupCard)}</div>
                </section>
              )}

              {!showTeams && !(showGroups && groups.length > 0) && (
                <Empty
                  icon={Search}
                  title="No groups or teams match"
                  cta={
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setSearch('')
                        setSelectedTopic('all')
                      }}
                    >
                      Show everything
                    </button>
                  }
                />
              )}

              <section className="siteCtaBand card">
                <Users size={24} strokeWidth={1.75} aria-hidden />
                <div>
                  <h2>Join a working group</h2>
                  <p className="meta">
                    Working-group channels, calls, and contact points open once
                    you are a member. Register in the Hub, pick your groups, and
                    finish each group’s short introduction to get started.
                  </p>
                </div>
                <A className="btn btn-primary" href="/join">
                  Join the YOUNGO Hub
                  <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
                </A>
              </section>

              <p className="metaMuted sitePageFootnote">
                Working groups may be added or reorganised by the constituency;
                this list follows the live Hub directory. Members find contact
                points, calls, and member channels{' '}
                <A href="/groups" className="inlineLink">
                  inside the Hub
                </A>
                .
              </p>
            </>
          )
        }}
      </Async>
    </div>
  )
}
