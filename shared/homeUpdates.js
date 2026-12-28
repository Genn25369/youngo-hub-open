/**
 * In-app "updates": recent published announcements that are not pinned.
 * They appear on member Home until the member marks them read. Nothing here
 * sends email or push; read state stays in the member's own browser.
 */
import { hookOf } from './sessionLayout.js'

const DAY = 86400000
export const UPDATE_WINDOW_DAYS = 21
export const MAX_UPDATES = 3

export function recentUpdates(
  announcements = [],
  groups = [],
  now = new Date(),
) {
  const names = new Map(groups.map((group) => [group.slug, group.name]))
  const since = now.getTime() - UPDATE_WINDOW_DAYS * DAY
  return announcements
    .filter((item) => !item.pinned && item.publishedAt)
    .filter((item) => {
      const at = new Date(item.publishedAt).getTime()
      return Number.isFinite(at) && at >= since && at <= now.getTime()
    })
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
    .slice(0, MAX_UPDATES)
    .map((item) => ({
      slug: item.slug,
      title: item.title,
      publishedAt: item.publishedAt,
      wg: item.wg || null,
      wgName: item.wg ? names.get(item.wg) || item.wg : null,
      href:
        item.wg && names.has(item.wg)
          ? `/groups/${item.wg}${item.slug ? `#news-${item.slug}` : ''}`
          : null,
      ctaUrl: item.ctaUrl || null,
      ctaLabel: item.ctaLabel || null,
      imageUrl: item.imageUrl || null,
      hook: hookOf(item.body),
      body: item.body || '',
    }))
}

export function unreadUpdates(updates = [], readSlugs = []) {
  const read = new Set(readSlugs)
  return updates.filter((item) => item.slug && !read.has(item.slug))
}
