import {
  OPERATIONAL_GROUP_SLUGS,
  OPERATIONAL_TEAMS,
  workingGroupTopic,
} from '../../shared/workingGroups.js'
import {
  compareGroupsByActivity,
  hasRecentActivity,
} from '../../shared/groupActivity.js'

// Members call these both "operational teams" and "operational working groups".
const TEAM_WORDS = 'operational teams operational working groups'

const clean = (value) =>
  String(value || '')
    .trim()
    .toLocaleLowerCase()
const byName = (a, b) => a.name.localeCompare(b.name)

/**
 * What the working-group directory shows, for the member and public pages.
 * Search always covers working groups and operational teams; topics and "your
 * groups" only shape the working-group list. Tags are searched only where the
 * page shows them.
 */
export function arrangeGroupDirectory({
  items = [],
  search = '',
  sort = 'activity',
  mine = new Set(),
  matchesTopic = null,
  searchTags = false,
  now = new Date(),
} = {}) {
  const needle = clean(search)
  const has = (...fields) => clean(fields.join(' ')).includes(needle)
  const order = sort === 'activity' ? compareGroupsByActivity : byName

  const yours =
    needle || matchesTopic
      ? []
      : items.filter((group) => mine.has(group.slug)).sort(order)
  const pinned = new Set(yours.map((group) => group.slug))

  const groups = items
    .filter((group) => {
      if (OPERATIONAL_GROUP_SLUGS.has(group.slug)) return false
      if (pinned.has(group.slug)) return false
      const topic = workingGroupTopic(group.slug)
      if (matchesTopic && !matchesTopic(topic?.key)) return false
      return has(
        group.name,
        group.focusLine,
        topic?.label,
        ...(searchTags ? group.tags || [] : []),
      )
    })
    .sort(order)

  const teams = OPERATIONAL_TEAMS.filter((team) =>
    has(team.name, team.summary, TEAM_WORDS),
  )

  // Quiet groups get their own heading, but never when that hides a result
  // list or leaves the main list empty.
  const recent = groups.filter((group) =>
    hasRecentActivity(group.activity, now),
  )
  const split = sort === 'activity' && !needle && recent.length > 0

  return {
    searching: Boolean(needle),
    yours,
    groups: split ? recent : groups,
    quiet: split ? groups.filter((group) => !recent.includes(group)) : [],
    teams,
    // Someone who typed a team's name wants the team, not groups that mention it.
    teamsFirst:
      Boolean(needle) &&
      teams.some((team) => clean(team.name).includes(needle)),
  }
}
