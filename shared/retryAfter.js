// Parse an HTTP Retry-After header (RFC 9110 §10.2.3): either a number of
// seconds or an HTTP date. Returns whole seconds to wait, or null when the
// server did not say. Capped so a bad header cannot lock a form for days.
const MAX_RETRY_SECONDS = 24 * 60 * 60

export function parseRetryAfter(value, now = Date.now()) {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (!text) return null
  if (/^\d+$/.test(text)) {
    const seconds = Number(text)
    return Number.isFinite(seconds)
      ? Math.min(Math.max(seconds, 0), MAX_RETRY_SECONDS)
      : null
  }
  // HTTP dates always name a weekday or month; reject bare numbers like -5.
  if (!/[a-z]/i.test(text)) return null
  const at = Date.parse(text)
  if (!Number.isFinite(at)) return null
  return Math.min(Math.max(Math.ceil((at - now) / 1000), 0), MAX_RETRY_SECONDS)
}

// "14:32 (Europe/Berlin)" style wall-clock label for the moment a retry is
// allowed, in the visitor's own time zone. Falls back to UTC.
export function retryClockLabel(
  retryAtMs,
  { timeZone, locale = 'en-GB' } = {},
) {
  let zone = timeZone
  try {
    zone ||= Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    zone = 'UTC'
  }
  let time
  try {
    time = new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: zone,
    }).format(new Date(retryAtMs))
  } catch {
    zone = 'UTC'
    time = new Date(retryAtMs).toISOString().slice(11, 16)
  }
  return `${time} (${zone})`
}

// Remaining wait as m:ss for the submit button, or null once allowed.
export function retryCountdown(retryAtMs, now = Date.now()) {
  const left = Math.ceil((retryAtMs - now) / 1000)
  if (!Number.isFinite(left) || left <= 0) return null
  const minutes = Math.floor(left / 60)
  const seconds = String(left % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}
