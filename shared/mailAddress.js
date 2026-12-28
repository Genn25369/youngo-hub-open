/** Combined people-from-the-directory and typed addresses on one draft. */
export const MAIL_RECIPIENT_LIMIT = 20

const LOCAL =
  /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/
const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

function domainToAscii(domain) {
  let parsed
  try {
    parsed = new URL(`http://${domain}`)
  } catch {
    return ''
  }
  if (
    parsed.username ||
    parsed.password ||
    parsed.port ||
    parsed.pathname !== '/' ||
    parsed.search ||
    parsed.hash
  ) {
    return ''
  }
  const host = parsed.hostname
  if (!host || host.startsWith('[') || host.includes(':')) return ''
  return host
}

function hasControlCharacter(value) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code <= 0x1f || code === 0x7f || code === 0x2028 || code === 0x2029) {
      return true
    }
  }
  return false
}

/**
 * Canonical mailbox key shared by validation, deduplication, suppression, and
 * limits.
 *
 * Case: the whole key is lowercased. The local part is treated as
 * case-insensitive so one person cannot be queued twice.
 * Plus tags and dots are preserved. They are not Gmail aliases.
 * Internationalized local parts and domain literals are rejected. SMTPUTF8 is
 * not assumed. Internationalized domains are accepted and stored as punycode
 * A-labels.
 * Display names, comments, and control characters are rejected so a value
 * cannot inject a second header or recipient.
 */
export function canonicalMailbox(input) {
  const raw = String(input ?? '')
  if (hasControlCharacter(raw)) return null
  const trimmed = raw.normalize('NFC').trim()
  if (!trimmed || trimmed.length > 254 || /[\s<>()[\]\\",:;]/.test(trimmed))
    return null
  const at = trimmed.indexOf('@')
  if (at <= 0 || at !== trimmed.lastIndexOf('@')) return null
  const local = trimmed.slice(0, at)
  const domain = trimmed.slice(at + 1)
  if (!LOCAL.test(local) || local.length > 64) return null
  const ascii = String(domainToAscii(domain) || '')
    .replace(/\.$/, '')
    .toLowerCase()
  if (
    !ascii ||
    ascii.length > 253 ||
    [...ascii].some((char) => char.charCodeAt(0) > 127)
  )
    return null
  const labels = ascii.split('.')
  if (labels.length < 2 || labels.some((label) => !DOMAIN_LABEL.test(label)))
    return null
  const key = `${local.toLowerCase()}@${ascii}`
  if (key.length > 254) return null
  return key
}

/** Split a paste or array on commas, semicolons, and newlines. */
export function parseMailboxList(value) {
  const source = Array.isArray(value) ? value : [value]
  const keys = []
  let invalid = 0
  for (const item of source) {
    const pieces = String(item ?? '').split(/[,;\n\r]+/)
    for (const piece of pieces) {
      if (!String(piece).trim()) continue
      const key = canonicalMailbox(piece)
      if (!key) invalid += 1
      else if (!keys.includes(key)) keys.push(key)
    }
  }
  return { keys, invalid }
}
