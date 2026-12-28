import {
  listFilingsWithDates,
  UNFCCC_FILINGS,
} from '../../shared/unfcccFilings.js'

const filingSlugs = new Set(UNFCCC_FILINGS.map((f) => f.slug))
export const isFilingBlock = (slug) => filingSlugs.has(slug)

// Read-only calendar projection. Keep the old portal UID for subscribers.
// Only the public catalogue supplies filing fields, never a meeting URL.
const milestones = [
  ['portal', 'Portal closes', 'deadlineAt'],
  ['draft', 'Draft due', 'draftDueAt'],
  ['sign-off', 'Sign-off', 'signOffAt'],
]
export function filingMilestoneSlug(slug, kind) {
  return kind === 'portal' ? slug : slug + '--' + kind
}
export function filingEntries() {
  return listFilingsWithDates().flatMap((f) =>
    milestones.flatMap(([kind, label, field]) => {
      const at = f[field]
      if (!at || !at.includes('T') || !Number.isFinite(Date.parse(at)))
        return []
      return [
        {
          slug: filingMilestoneSlug(f.slug, kind),
          filingSlug: f.slug,
          label,
          type: 'deadline',
          title: label + ' · ' + f.title,
          startsAt: at,
          endsAt: at,
          wg: f.wg,
          description: f.summary,
          portalUrl: f.portalUrl,
          linkLabel: f.linkLabel,
        },
      ]
    }),
  )
}

export function calendarEntries(events) {
  return [
    ...events.filter((e) => !isFilingBlock(e.slug)),
    ...filingEntries(),
  ].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
}
