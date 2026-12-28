/**
 * Safe inline links in member-facing text (announcement bodies, intros,
 * callouts, session descriptions).
 *
 * Two forms become links: bare http(s) web addresses, and Markdown-style
 * `[label](https://…)` links. Only http:, https: and mailto: targets are
 * allowed; anything else (javascript:, data:, vbscript:, relative paths…)
 * stays exactly as the author typed it, as plain text.
 *
 * This module only tokenizes. React rendering lives in
 * src/components/LinkedText.jsx and never uses dangerouslySetInnerHTML;
 * email/push text uses linkTextToPlain().
 */

const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])

// [label](target). The label cannot span lines or contain brackets. The
// target may contain one level of balanced parentheses (Wikipedia-style).
const MARKDOWN_LINK =
  /\[([^[\]\n]{1,300})\]\(\s*([^\s()]*(?:\([^\s()]*\)[^\s()]*)*)\s*\)/y
// Bare web address. Stops at whitespace and characters that never end a URL
// in running text.
const BARE_URL = /(?:https?:\/\/|mailto:)[^\s<>"'`]+/iy
const TRAILING_PUNCTUATION = /[.,;:!?'"*_]+$/

/** The normalized href for an allowed target, or null. */
export function safeHref(value) {
  const text = String(value ?? '').trim()
  if (!text || text.length > 2048) return null
  // Reject control characters and backslashes that browsers may "repair".
  for (const char of text) {
    const code = char.charCodeAt(0)
    if (code < 0x20 || code === 0x7f || char === '\\') return null
  }
  let url
  try {
    url = new URL(text)
  } catch {
    return null
  }
  if (!SAFE_PROTOCOLS.has(url.protocol)) return null
  if (url.protocol !== 'mailto:') {
    if (!url.hostname) return null
    if (url.username || url.password) return null
  } else if (!/^mailto:[^\s@]+@[^\s@]+$/i.test(text.split('?')[0])) {
    return null
  }
  return url.href
}

export function isExternalHref(href) {
  return /^https?:/i.test(String(href || ''))
}

function trimBareUrl(raw) {
  let url = raw
  for (;;) {
    const before = url
    url = url.replace(TRAILING_PUNCTUATION, '')
    // Drop a closing bracket that has no opening partner inside the URL,
    // e.g. "(see https://x.org/a)".
    for (const [open, close] of [
      ['(', ')'],
      ['[', ']'],
    ]) {
      while (
        url.endsWith(close) &&
        url.split(close).length > url.split(open).length
      )
        url = url.slice(0, -1)
    }
    if (url === before) return url
  }
}

function pushText(segments, text) {
  if (!text) return
  const last = segments[segments.length - 1]
  if (last?.type === 'text') last.text += text
  else segments.push({ type: 'text', text })
}

/**
 * Split text into [{ type: 'text', text }] and
 * [{ type: 'link', text, href, external }] segments.
 */
export function linkSegments(input) {
  const source = String(input ?? '')
  const segments = []
  let index = 0
  let textStart = 0
  while (index < source.length) {
    const char = source[index]
    if (char === '[') {
      MARKDOWN_LINK.lastIndex = index
      const match = MARKDOWN_LINK.exec(source)
      if (match) {
        const href = safeHref(match[2])
        const label = match[1].trim()
        if (href && label) {
          pushText(segments, source.slice(textStart, index))
          segments.push({
            type: 'link',
            text: label,
            href,
            external: isExternalHref(href),
          })
        } else {
          // Unsafe or empty target: keep the author's text verbatim.
          pushText(segments, source.slice(textStart, index + match[0].length))
        }
        index += match[0].length
        textStart = index
        continue
      }
    }
    if (
      (char === 'h' || char === 'H' || char === 'm' || char === 'M') &&
      (index === 0 || !/[\w/@.-]/.test(source[index - 1]))
    ) {
      BARE_URL.lastIndex = index
      const match = BARE_URL.exec(source)
      if (match) {
        const raw = trimBareUrl(match[0])
        const href = safeHref(raw)
        if (href) {
          pushText(segments, source.slice(textStart, index))
          segments.push({
            type: 'link',
            text: raw.replace(/^mailto:/i, ''),
            href,
            external: isExternalHref(href),
            bare: true,
          })
          index += raw.length
          textStart = index
          continue
        }
      }
    }
    index += 1
  }
  pushText(segments, source.slice(textStart))
  return segments
}

/** True when the text contains at least one renderable link. */
export function hasLinks(text) {
  return linkSegments(text).some((segment) => segment.type === 'link')
}

/**
 * Plain-text version for email subjects, push and inbox text: Markdown links
 * become "label (url)"; bare URLs stay as typed.
 */
export function linkTextToPlain(text) {
  return linkSegments(text)
    .map((segment) => {
      if (segment.type === 'text') return segment.text
      if (segment.bare) return segment.text
      const shown = segment.href.replace(/^mailto:/i, '')
      return segment.text === shown ? shown : `${segment.text} (${shown})`
    })
    .join('')
}

/**
 * Visible text, with Markdown links reduced to their labels. Used for
 * length limits and "no raw web address" checks on short fields.
 */
export function linkTextVisible(text) {
  return linkSegments(text)
    .map((segment) => segment.text)
    .join('')
}
