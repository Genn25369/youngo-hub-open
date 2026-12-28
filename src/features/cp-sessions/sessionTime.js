import {
  formatInZone,
  zoneCity,
  zonedTimeToUtc,
} from '../../../shared/cpSessions.js'

export const BANGKOK = 'Asia/Bangkok'

export function viewerZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

const FALLBACK_ZONES = [
  'UTC',
  'Asia/Bangkok',
  'Europe/London',
  'Europe/Berlin',
  'Africa/Nairobi',
  'Africa/Lagos',
  'Asia/Kolkata',
  'Asia/Manila',
  'Asia/Tokyo',
  'Australia/Sydney',
  'America/New_York',
  'America/Sao_Paulo',
  'America/Mexico_City',
  'America/Los_Angeles',
]

export function timeZoneOptions() {
  const mine = viewerZone()
  let all = FALLBACK_ZONES
  try {
    all = Intl.supportedValuesOf('timeZone')
  } catch {
    /* older browsers */
  }
  const first = [
    { value: 'UTC', label: 'UTC (recommended)' },
    { value: BANGKOK, label: 'Bangkok time (ICT, UTC+7)' },
  ]
  if (mine !== 'UTC' && mine !== BANGKOK)
    first.push({
      value: mine,
      label: `Your time zone · ${mine.replaceAll('_', ' ')}`,
    })
  const seen = new Set(first.map((o) => o.value))
  return [
    ...first,
    ...all
      .filter((zone) => !seen.has(zone))
      .map((zone) => ({ value: zone, label: zone.replaceAll('_', ' ') })),
  ]
}

/** Lines for the live preview: UTC, Bangkok and the viewer's own zone. */
export function previewLines({ date, time, timeZone }) {
  if (!date || !time) return null
  const iso = zonedTimeToUtc(date, time, timeZone || 'UTC')
  if (!iso) return { error: 'That time does not exist in this time zone.' }
  const mine = viewerZone()
  const lines = [
    { label: 'UTC', value: formatInZone(iso, 'UTC') },
    { label: 'Bangkok (ICT)', value: formatInZone(iso, BANGKOK) },
  ]
  if (mine !== 'UTC' && mine !== BANGKOK)
    lines.push({
      label: `Your time (${zoneCity(mine)})`,
      value: formatInZone(iso, mine),
    })
  return { iso, lines }
}
