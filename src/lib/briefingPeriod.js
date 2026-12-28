const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

function parts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return null
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return { year: m[1], month: MONTHS[month - 1], day }
}

/** "2026-11-01" to "2026-12-26" becomes "1 Nov to 26 Dec 2026". */
export function friendlyDateRange(start, end) {
  const a = parts(start)
  const b = parts(end)
  if (!a || !b) return `${start} to ${end}`
  if (a.year === b.year) {
    if (a.month === b.month && a.day === b.day)
      return `${a.day} ${a.month} ${a.year}`
    return `${a.day} ${a.month} to ${b.day} ${b.month} ${b.year}`
  }
  return `${a.day} ${a.month} ${a.year} to ${b.day} ${b.month} ${b.year}`
}

/**
 * Shows a briefing period with friendly dates. Agent submissions store
 * "Negotiations briefing, 2026-11-01 to 2026-12-26"; other labels are kept.
 */
export function friendlyPeriod(value) {
  if (!value) return ''
  let text = ''
  if (typeof value === 'string') text = value
  else if (typeof value.label === 'string') text = value.label
  else if (value.start && value.end) text = `${value.start} to ${value.end}`
  if (!text) return ''
  const prefix = text.match(/^Negotiations briefing,\s*/i)
  const rest = prefix ? text.slice(prefix[0].length) : text
  const range = rest.match(
    /^(\d{4}-\d{2}-\d{2})\s*(?:\/|to|–|-)\s*(\d{4}-\d{2}-\d{2})$/,
  )
  if (!range) return text
  return friendlyDateRange(range[1], range[2])
}
