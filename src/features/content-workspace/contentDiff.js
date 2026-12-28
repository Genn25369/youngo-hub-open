/**
 * "What changed" for the content studio: compares a draft revision with the
 * version members currently see, field by field, with a word-level diff for
 * text. Pure functions, no React, so they are unit tested directly.
 */

const SKIP_KEYS = new Set([
  'slug',
  'publishedAt',
  'revisionId',
  'baseRevisionId',
  'basePublicationStatus',
  'id',
  'status',
  'wgName',
  'unpublishedAt',
])

const FIELD_LABELS = {
  title: 'Title',
  body: 'Text',
  description: 'Description',
  intro: 'Introduction',
  badge: 'Badge',
  callout: 'Callout',
  pinned: 'Pinned on Home',
  ctaUrl: 'Button link',
  ctaLabel: 'Button label',
  ctaDeadlineAt: 'Button deadline',
  imageUrl: 'Poster or image',
  wg: 'Working group',
  streams: 'Workstreams',
  community: 'Community chat',
  pack: 'Resource pack',
  consultations: 'Consultations',
  agenda: 'Agenda',
  layout: 'Layout',
  type: 'Event type',
  startsAt: 'Starts',
  endsAt: 'Ends',
  meetingUrl: 'Meeting link',
  recordingUrl: 'Recording link',
  remindAllMembers: 'Reminders to all members',
  sections: 'Sections',
}

const MAX_TOKENS = 4000

function isEmpty(value) {
  return (
    value == null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === 0)
  )
}

/** A stable, human-readable text form of any payload value. */
export function readable(value, indent = '') {
  if (value == null) return ''
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value !== 'object') return String(value)
  if (Array.isArray(value))
    return value
      .map((item) => {
        const text = readable(item, `${indent}  `)
        return typeof item === 'object' && item
          ? `${indent}- ${text.trimStart()}`
          : `${indent}- ${text}`
      })
      .join('\n')
  // Named links read as "label → url".
  if (
    Object.keys(value).every((key) => ['label', 'url'].includes(key)) &&
    value.url
  )
    return `${value.label || ''} → ${value.url}`
  if (value.slug && value.name && Object.keys(value).length <= 3)
    return value.name
  return Object.entries(value)
    .filter(([, item]) => !isEmpty(item))
    .map(([key, item]) => {
      const text = readable(item, `${indent}  `)
      return typeof item === 'object' && item && !text.includes('→')
        ? `${indent}${key}:\n${text}`
        : `${indent}${key}: ${text.trimStart()}`
    })
    .join('\n')
}

function normalize(key, value) {
  if (key === 'wg' && value && typeof value === 'object') return value.slug
  if (key === 'pinned' || key === 'remindAllMembers') return Boolean(value)
  return value
}

// Words keep their trailing whitespace so the diff never aligns on spaces.
function tokens(text) {
  return String(text || '').match(/\S+\s*|\s+/g) || []
}

// Within each run of changes, show everything removed first, then everything
// added, so a reworded phrase reads as "old phrase" → "new phrase".
function grouped(parts) {
  const out = []
  let del = ''
  let add = ''
  const flush = () => {
    if (del) out.push({ op: 'del', text: del })
    if (add) out.push({ op: 'add', text: add })
    del = ''
    add = ''
  }
  for (const part of parts) {
    if (part.op === 'same') {
      flush()
      out.push(part)
    } else if (part.op === 'del') del += part.text
    else add += part.text
  }
  flush()
  return out
}

/** Word-level diff: [{ op: 'same' | 'add' | 'del', text }]. */
export function diffWords(before, after) {
  const a = tokens(before)
  const b = tokens(after)
  if (a.length * b.length > (MAX_TOKENS * MAX_TOKENS) / 4) {
    return [
      ...(a.length ? [{ op: 'del', text: a.join('') }] : []),
      ...(b.length ? [{ op: 'add', text: b.join('') }] : []),
    ]
  }
  // Longest common subsequence table, filled from the end.
  const rows = a.length + 1
  const cols = b.length + 1
  const table = new Uint32Array(rows * cols)
  for (let i = a.length - 1; i >= 0; i -= 1)
    for (let j = b.length - 1; j >= 0; j -= 1)
      table[i * cols + j] =
        a[i] === b[j]
          ? table[(i + 1) * cols + j + 1] + 1
          : Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1])
  const out = []
  const push = (op, text) => {
    const last = out[out.length - 1]
    if (last?.op === op) last.text += text
    else out.push({ op, text })
  }
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push('same', a[i])
      i += 1
      j += 1
    } else if (table[(i + 1) * cols + j] >= table[i * cols + j + 1]) {
      push('del', a[i])
      i += 1
    } else {
      push('add', b[j])
      j += 1
    }
  }
  while (i < a.length) push('del', a[i++])
  while (j < b.length) push('add', b[j++])
  return grouped(out)
}

/**
 * Field-level changes between the live payload and the draft. Returns
 * [{ key, label, before, after, parts }] for changed fields only.
 */
export function fieldChanges(live, draft) {
  const before = live || {}
  const after = draft || {}
  const keys = [
    ...new Set([...Object.keys(after), ...Object.keys(before)]),
  ].filter((key) => !SKIP_KEYS.has(key))
  const changes = []
  for (const key of keys) {
    // Keys only on the live record that the draft never carries (computed
    // view fields) are not edits.
    if (!(key in after) && !(key in FIELD_LABELS)) continue
    const old = readable(normalize(key, before[key]))
    const next = readable(normalize(key, after[key]))
    if (old === next) continue
    changes.push({
      key,
      label: FIELD_LABELS[key] || key,
      before: old,
      after: next,
      parts: diffWords(old, next),
    })
  }
  const order = Object.keys(FIELD_LABELS)
  return changes.sort(
    (x, y) =>
      (order.indexOf(x.key) + 1 || 99) - (order.indexOf(y.key) + 1 || 99),
  )
}

/**
 * The payload members see now for a queue item, or null for new content.
 * Prefers the exact published payload; falls back to the live list.
 */
export function livePayloadFor(item, data) {
  const publication = (data?.publications || []).find(
    (entry) =>
      entry.contentType === item.contentType &&
      entry.contentKey === item.contentKey &&
      entry.status !== 'unpublished',
  )
  if (publication?.revisionId === item.id) return null
  if (publication) return publication.payload
  if (item.contentType === 'page')
    return (
      (data?.pages || []).find((page) => page.slug === item.contentKey) || null
    )
  const list =
    item.contentType === 'event'
      ? data?.live?.events
      : item.contentType === 'announcement'
        ? data?.live?.announcements
        : null
  return (list || []).find((entry) => entry.slug === item.contentKey) || null
}
