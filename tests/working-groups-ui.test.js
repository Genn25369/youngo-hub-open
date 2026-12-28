import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { arrangeGroupDirectory } from '../src/lib/groupDirectory.js'
import { groupNextStep } from '../src/lib/groupNextStep.js'
import { emptyGroupActivity } from '../shared/groupActivity.js'
import { OPERATIONAL_TEAMS } from '../shared/workingGroups.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('detail routes open as full-canvas spaces instead of RoutePeek drawers', async () => {
  const [app, ui, wgCards, cards, profile, groupDetail] = await Promise.all([
    read('src/App.jsx'),
    read('src/components/ui.jsx'),
    read('src/components/WorkingGroupCards.jsx'),
    read('src/components/cards.jsx'),
    read('src/pages/Profile.jsx'),
    read('src/pages/GroupDetail.jsx'),
  ])

  assert.doesNotMatch(app, /const PEEK_ROUTES\s*=/)
  assert.doesNotMatch(app, /<RoutePeek/)
  assert.match(ui, /peek = false/)

  assert.doesNotMatch(wgCards, /\bpeek\b/)
  assert.doesNotMatch(profile, /\bpeek\b/)
  assert.doesNotMatch(
    groupDetail,
    /href=\{`\/groups\/\$\{g\.slug\}\/\$\{force\.slug\}`\}[\s\S]*?\bpeek\b/,
  )
  assert.doesNotMatch(cards, /\bpeek\b/)
})

test('GroupSpaceBar unifies group overview, workspace, and group switching with Tabler icons', async () => {
  const [bar, detail, workspace, taskForce, groupsPage] = await Promise.all([
    read('src/components/GroupSpaceBar.jsx'),
    read('src/pages/GroupDetail.jsx'),
    read('src/pages/Workspace.jsx'),
    read('src/pages/TaskForce.jsx'),
    read('src/pages/Groups.jsx'),
  ])

  assert.match(bar, /from 'react-icons\/tb'/)
  assert.doesNotMatch(bar, /from 'react-icons\/(?:fa|si|ri|vsc)/)
  assert.match(bar, /event\.key === 'Escape'/)
  assert.match(
    bar,
    /aria-current=\{activeTab === 'overview' \? 'page' : undefined\}/,
  )
  assert.match(
    bar,
    /aria-current=\{activeTab === 'workspace' \? 'page' : undefined\}/,
  )
  assert.match(bar, /<BackLink href=\{backHref\}>\{backLabel\}<\/BackLink>/)

  assert.match(detail, /<GroupSpaceBar/)
  assert.match(detail, /className="detailPage wgDetailPage"/)
  assert.match(
    detail,
    /unlocked=\{Boolean\(groupData\?\.introductionComplete\)\}/,
  )
  assert.match(workspace, /<GroupSpaceBar/)
  assert.match(taskForce, /<GroupSpaceBar/)
  assert.match(groupsPage, /<YourGroupCard/)
})

test('GroupSpaceBar supports switcher keyboard navigation, no interest pin, and section spy', async () => {
  const [bar, coreRoute, accountsLib, siteGroups] = await Promise.all([
    read('src/components/GroupSpaceBar.jsx'),
    read('server/routes/member/core.js'),
    read('server/lib/accounts.js'),
    read('src/pages/site/SiteWorkingGroups.jsx'),
  ])

  assert.match(bar, /event\.key === 'ArrowDown'/)
  assert.match(bar, /event\.key === 'ArrowUp'/)
  assert.match(bar, /event\.key === 'Enter'/)
  assert.match(bar, /aria-activedescendant/)
  assert.match(bar, /role="listbox"/)
  assert.match(bar, /role="option"/)
  assert.match(bar, /IntersectionObserver/)
  assert.doesNotMatch(bar, /wg-interests/)
  assert.doesNotMatch(bar, /wgPinBtn/)

  assert.match(coreRoute, /router\.patch\('\/wg-interests'/)
  assert.match(coreRoute, /requireVerified\(req, res\)/)
  assert.doesNotMatch(coreRoute, /updateAccountWgInterests/)
  assert.match(accountsLib, /export function validateRegistrationBio/)
  assert.doesNotMatch(accountsLib, /SET wg_interests/)

  assert.match(siteGroups, /<FilterPill/)
  assert.match(siteGroups, /Search groups and teams/)
  assert.match(siteGroups, /No groups or teams match/)

  const [energyHero, adaptationPanel] = await Promise.all([
    read('src/components/EnergyGroupHero.jsx'),
    read('src/components/AdaptationGroupPanel.jsx'),
  ])
  for (const hero of [energyHero, adaptationPanel]) {
    assert.match(
      hero,
      /unlocked \? 'Open workspace' : 'Start the introduction'/,
    )
    // A second button appears only once there is something to rewatch.
    assert.match(hero, /\{unlocked && \([\s\S]*?Rewatch the introduction/)
  }
})

const now = new Date('2026-12-22T12:00:00Z')
const group = (slug, name, activity, extra = {}) => ({
  slug,
  name,
  activity: { ...emptyGroupActivity(), ...activity },
  ...extra,
})
const items = [
  group('water', 'Water', {}),
  group('energy', 'Energy', {
    latestActivityAt: '2026-12-20T10:00:00Z',
    latestActivityKind: 'event',
  }),
  group('health', 'Health', { nextEventAt: '2027-01-03T16:00:00Z' }),
  group('ace', 'ACE', {
    latestActivityAt: '2026-06-01T10:00:00Z',
    latestActivityKind: 'event',
  }),
  group('coy', 'Conference of Youth', {}),
]
const slugs = (list) => list.map((item) => item.slug)

test('the directory lists active groups first and sets quiet groups apart', () => {
  const view = arrangeGroupDirectory({ items, now })
  assert.deepEqual(slugs(view.groups), ['energy', 'health'])
  // An old date is quiet too, and operational groups never join this list.
  assert.deepEqual(slugs(view.quiet), ['ace', 'water'])

  const byName = arrangeGroupDirectory({ items, sort: 'name', now })
  assert.deepEqual(slugs(byName.groups), ['ace', 'energy', 'health', 'water'])
  assert.deepEqual(byName.quiet, [])

  // With no activity data at all, everything stays in the main list.
  const bare = arrangeGroupDirectory({ items: [items[0]], now })
  assert.deepEqual(slugs(bare.groups), ['water'])
  assert.deepEqual(bare.quiet, [])
})

test('search finds operational teams by what members call them', () => {
  for (const search of [
    'operational',
    'Operational teams',
    'operational working groups',
  ]) {
    const view = arrangeGroupDirectory({ items, search, now })
    assert.equal(view.teams.length, OPERATIONAL_TEAMS.length, search)
    assert.deepEqual(view.groups, [], search)
  }
  const policy = arrangeGroupDirectory({ items, search: 'policy team', now })
  assert.deepEqual(
    policy.teams.map((team) => team.key),
    ['policy-team'],
  )
  assert.equal(policy.teamsFirst, true)
  assert.deepEqual(
    arrangeGroupDirectory({ items, search: 'zzz', now }).teams,
    [],
  )
})

test('topics narrow working groups but never hide the teams', () => {
  const pinned = arrangeGroupDirectory({
    items,
    mine: new Set(['energy']),
    now,
  })
  assert.deepEqual(slugs(pinned.yours), ['energy'])
  assert.equal(slugs(pinned.groups).includes('energy'), false)

  const topic = arrangeGroupDirectory({
    items,
    mine: new Set(['energy']),
    matchesTopic: (key) => key === 'economy-technology',
    now,
  })
  assert.deepEqual(topic.yours, [])
  assert.deepEqual(slugs(topic.groups), ['energy'])
  assert.equal(topic.teams.length, OPERATIONAL_TEAMS.length)
})

test('both directories link to operational teams and only offer a real join form', async () => {
  const [app, groupsPage, siteGroups, cards] = await Promise.all([
    read('src/App.jsx'),
    read('src/pages/Groups.jsx'),
    read('src/pages/site/SiteWorkingGroups.jsx'),
    read('src/components/WorkingGroupCards.jsx'),
  ])
  // The teams address must be matched before the /groups/:slug page.
  assert.ok(app.indexOf('teams\\/?$/, Groups]') > 0)
  assert.ok(app.indexOf('teams\\/?$/, Groups]') < app.indexOf('GroupDetail],'))
  for (const page of [groupsPage, siteGroups]) {
    assert.match(page, /arrangeGroupDirectory/)
    assert.match(page, /useState\('activity'\)/)
    assert.match(page, /<GroupSort/)
  }
  assert.match(siteGroups, /\/about\/working-groups\/teams/)
  assert.match(cards, /const joinUrl = group\.join\?\.url/)
  assert.doesNotMatch(cards, /hasJoinPath|Join form/)
})

test('the group name and next step come before the tabs', async () => {
  const [bar, detail, workspace] = await Promise.all([
    read('src/components/GroupSpaceBar.jsx'),
    read('src/pages/GroupDetail.jsx'),
    read('src/pages/Workspace.jsx'),
  ])
  assert.ok(bar.indexOf('{children}') > bar.indexOf('className="wgSpaceBar"'))
  assert.ok(
    bar.indexOf('{children}') < bar.indexOf('className="wgSpaceTabsRow"'),
  )
  assert.match(detail, /<GroupSpaceBar[\s\S]*?<GroupHeader group=\{groupData\}/)
  assert.match(
    workspace,
    /<GroupSpaceBar[\s\S]*?<PageHeader[\s\S]*?<\/GroupSpaceBar>/,
  )
  // The People link shows only when the section does.
  assert.match(detail, /if \(people\.length > 0\) anchors\.push/)
})

test('each group offers one next step that follows the member’s progress', () => {
  const plain = { slug: 'water', name: 'Water' }
  const withForm = {
    slug: 'cwp',
    name: 'CWP',
    join: { url: 'https://forms.gle/example', label: 'CWP Membership Form' },
  }
  const start = { label: 'Start the introduction', href: '/workspace/water' }

  assert.deepEqual(groupNextStep(plain).primary, start)
  assert.equal(groupNextStep(plain).secondary, null)

  const joining = groupNextStep(withForm)
  assert.equal(joining.primary.href, withForm.join.url)
  assert.equal(joining.secondary.href, '/workspace/cwp')

  const open = groupNextStep({ ...withForm, introductionComplete: true })
  assert.deepEqual(open.primary, {
    label: 'Open workspace',
    href: '/workspace/cwp',
  })
  assert.equal(open.secondary.href, withForm.join.url)
})
