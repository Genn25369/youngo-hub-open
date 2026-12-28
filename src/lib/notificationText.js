const URL_RE = /https?:\/\/[^\s<>()]+/gi
const TRAILING_PUNCT_RE = /[.,;:!?)\]]+$/

const INTERNAL_HOSTS = new Set([
  'youngohub.org',
  'www.youngohub.org',
  'hub.youngo.org',
])

const PATH_LABELS = {
  '/': 'YOUNGO Hub',
  '/groups': 'Working groups',
  '/groups/teams': 'Operational teams',
  '/groups/gender': 'Women & Gender WG',
  '/groups/just-transition': 'Just Transition WG',
  '/groups/energy': 'Energy WG',
  '/groups/adaptation': 'Adaptation WG',
  '/groups/agriculture': 'Food & Agriculture WG',
  '/groups/ace': 'ACE WG',
  '/groups/finance': 'Finance & Markets WG',
  '/groups/cwp': 'CWP WG',
  '/submissions': 'Policy & statements',
  '/opportunities': 'Opportunities',
  '/calendar': 'Calendar',
  '/council': 'Decisions',
  '/resources': 'Resources',
  '/notifications': 'Notifications',
}

function titleizeSlug(slug) {
  return decodeURIComponent(slug)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

export function describeNotificationUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl)
    const host = parsed.hostname.toLowerCase()
    const path = parsed.pathname.replace(/\/+$/, '') || '/'
    const fullInternal = `${path}${parsed.search}${parsed.hash}`
    const internal = INTERNAL_HOSTS.has(host)

    if (internal) {
      if (PATH_LABELS[path]) {
        return {
          href: fullInternal,
          label: PATH_LABELS[path],
          internal: true,
          raw: rawUrl,
        }
      }
      const groupMatch = path.match(/^\/groups\/([^/]+)$/)
      if (groupMatch) {
        return {
          href: fullInternal,
          label: `${titleizeSlug(groupMatch[1])} WG`,
          internal: true,
          raw: rawUrl,
        }
      }
      const cleanPath = path === '/' ? 'YOUNGO Hub' : path.slice(1)
      return {
        href: fullInternal,
        label: cleanPath,
        internal: true,
        raw: rawUrl,
      }
    }

    const shortHost = host.replace(/^www\./, '')
    const shortPath =
      path && path !== '/'
        ? path.length > 26
          ? `${path.slice(0, 24)}…`
          : path
        : ''
    return {
      href: rawUrl,
      label: `${shortHost}${shortPath}`,
      internal: false,
      raw: rawUrl,
    }
  } catch {
    return { href: rawUrl, label: rawUrl, internal: false, raw: rawUrl }
  }
}

/**
 * Splits a notification body into text and structured link tokens while
 * deduplicating extracted links so UIs can render crisp inline links and
 * optional link chips instead of raw https:// strings.
 */
export function parseNotificationBody(text) {
  if (!text) return { tokens: [], links: [] }
  const tokens = []
  const links = []
  const seen = new Set()
  let lastIndex = 0

  for (const match of text.matchAll(URL_RE)) {
    const start = match.index ?? 0
    let raw = match[0]
    let trailing = ''
    const punct = raw.match(TRAILING_PUNCT_RE)
    if (punct) {
      trailing = punct[0]
      raw = raw.slice(0, -trailing.length)
    }

    if (start > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, start) })
    }

    const described = describeNotificationUrl(raw)
    tokens.push({ type: 'link', ...described })
    if (!seen.has(described.href)) {
      seen.add(described.href)
      links.push(described)
    }

    if (trailing) {
      tokens.push({ type: 'text', value: trailing })
    }
    lastIndex = start + match[0].length
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) })
  }

  return { tokens, links }
}

/**
 * Clean single-string preview for clamped 2-line notification rows.
 * Replaces raw URLs with readable labels so previews stay scannable.
 */
export function notificationPreviewText(text) {
  if (!text) return ''
  const { tokens } = parseNotificationBody(text)
  return tokens
    .map((token) => (token.type === 'link' ? token.label : token.value))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Groups notifications by urgency and calendar day (local time):
 * - "Needs action" pinned first (action_point items)
 * - "Today" (created on the current calendar day)
 * - "Yesterday" (created on the previous calendar day)
 * - "Earlier" (older items)
 */
function startOfLocalDay(ms) {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function groupNotifications(
  items,
  { pinActions = true, now = Date.now() } = {},
) {
  if (!Array.isArray(items) || items.length === 0) return []
  const actions = []
  const today = []
  const yesterday = []
  const earlier = []
  const todayStart = startOfLocalDay(now)
  const yesterdayStart = startOfLocalDay(todayStart - 12 * 60 * 60 * 1000)

  for (const item of items) {
    if (pinActions && item.category === 'action_point') {
      actions.push(item)
      continue
    }
    const at = new Date(item.createdAt).getTime()
    if (Number.isFinite(at) && at >= todayStart) {
      today.push(item)
    } else if (Number.isFinite(at) && at >= yesterdayStart) {
      yesterday.push(item)
    } else {
      earlier.push(item)
    }
  }

  const groups = []
  if (actions.length > 0) {
    groups.push({ key: 'action', label: 'Needs action', items: actions })
  }
  if (today.length > 0) {
    groups.push({ key: 'today', label: 'Today', items: today })
  }
  if (yesterday.length > 0) {
    groups.push({ key: 'yesterday', label: 'Yesterday', items: yesterday })
  }
  if (earlier.length > 0) {
    groups.push({
      key: 'earlier',
      label:
        today.length > 0 || yesterday.length > 0 || actions.length > 0
          ? 'Earlier'
          : 'Updates',
      items: earlier,
    })
  }
  return groups
}

export function formatFullTimestamp(value) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
