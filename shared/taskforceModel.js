/** Shared helpers for Hub taskforces (campaigns of joinable workstreams). */
export const TASKFORCE_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const TASKFORCE_SOURCES = Object.freeze([
  'hub_join',
  'hub_confirm',
  'admin',
])

export function isTaskforceKey(value) {
  return (
    typeof value === 'string' &&
    value.length <= 80 &&
    TASKFORCE_KEY_PATTERN.test(value)
  )
}

/** "12 joined" / "1 joined". */
export function joinedLabel(count) {
  const n = Number(count) || 0
  return `${n} joined`
}

function csvCell(value) {
  let text = value == null ? '' : String(value)
  // Neutralise spreadsheet formulas in member-provided names.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export const TASKFORCE_CSV_COLUMNS = Object.freeze([
  ['campaign_key', 'Campaign'],
  ['taskforce_key', 'Taskforce key'],
  ['taskforce_title', 'Taskforce'],
  ['name', 'Name'],
  ['email', 'Email'],
  ['country', 'Country'],
  ['status', 'Status'],
  ['joined_at', 'Joined via Hub at (UTC)'],
  ['left_at', 'Left at (UTC)'],
  ['source', 'Source'],
])

export function taskforceMembersCsv(rows) {
  const lines = [
    TASKFORCE_CSV_COLUMNS.map(([, label]) => csvCell(label)).join(','),
  ]
  for (const row of rows) {
    lines.push(
      TASKFORCE_CSV_COLUMNS.map(([key]) => csvCell(row[key])).join(','),
    )
  }
  return '\ufeff' + lines.join('\r\n') + '\r\n'
}
