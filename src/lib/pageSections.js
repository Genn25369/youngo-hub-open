// Combine only close pairs; keep the other member destinations directly visible.
export const PAGE_SECTIONS = {
  people: {
    label: 'People & contacts',
    href: '/directory/people',
    items: [
      { href: '/directory/people', label: 'Members' },
      { href: '/directory', label: 'Contacts' },
    ],
  },
  groups: {
    label: 'Groups & mandates',
    href: '/groups',
    items: [
      { href: '/groups', label: 'Working groups', short: 'WGs' },
      { href: '/groups/teams', label: 'Operational teams', short: 'Teams' },
      { href: '/platform', label: 'Bodies & mandates', short: 'Mandates' },
    ],
  },
  membership: {
    label: 'Membership Team',
    href: '/team/membership',
    items: [
      { href: '/team/membership', label: 'Applications' },
      { href: '/team/membership/renewals', label: 'Onboarding & renewal' },
      { href: '/team/membership/verified-list', label: 'Verified list' },
    ],
  },
  review: {
    label: 'Review queue',
    href: '/staff/review',
    items: [
      { href: '/staff/review', label: 'Improvement tickets' },
      { href: '/staff/review/opportunities', label: 'Organisation postings' },
      { href: '/staff/review/requests', label: 'Organisation requests' },
    ],
  },
}

const matches = (path, href) => path === href || path.startsWith(`${href}/`)

export function pageSectionFor(path) {
  if (matches(path, '/platform/partnerships')) return null
  return (
    Object.entries(PAGE_SECTIONS)
      .flatMap(([section, { items }]) =>
        items.map((item) => ({ section, ...item })),
      )
      .filter((item) => matches(path, item.href))
      .sort((a, b) => b.href.length - a.href.length)[0] || null
  )
}

export function navigationActive(path, href) {
  const current = pageSectionFor(path)
  if (current && PAGE_SECTIONS[current.section].href === href) return true
  if (['/', '/directory', '/platform'].includes(href)) return path === href
  return matches(path, href)
}
