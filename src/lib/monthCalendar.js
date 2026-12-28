import { dayKey } from './time.js'
const DAY_MS = 86_400_000

export function calendarMonth(date = new Date(), tz = 'UTC') {
  const [year, month] = eventDateKey(date, tz).split('-').map(Number)
  return { year, month: month - 1 }
}

export function shiftCalendarMonth({ year, month }, amount) {
  const date = new Date(Date.UTC(year, month + amount, 1))
  return calendarMonth(date)
}

export function eventDateKey(iso, tz = 'UTC') {
  return dayKey(iso, tz)
}

export function groupEventsByDate(events, tz = 'UTC') {
  const grouped = new Map()
  for (const event of events) {
    const key = eventDateKey(event.startsAt, tz)
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key).push(event)
  }
  return grouped
}

export function eventsInCalendarMonth(events, { year, month }, tz = 'UTC') {
  const prefix = year + '-' + String(month + 1).padStart(2, '0') + '-'
  return events.filter((e) => eventDateKey(e.startsAt, tz).startsWith(prefix))
}

export function eventsOnCalendarDay(events, key, tz = 'UTC') {
  return events.filter((e) => eventDateKey(e.startsAt, tz) === key)
}

export function eventsInCalendarWeek(events, date = new Date(), tz = 'UTC') {
  // Compare local date keys on a civil calendar, even for 23/25-hour days.
  const today = new Date(eventDateKey(date, tz))
  const start = today.getTime() - ((today.getUTCDay() + 6) % 7) * DAY_MS
  return events.filter((e) => {
    const day = Date.parse(eventDateKey(e.startsAt, tz))
    return day >= start && day < start + 7 * DAY_MS
  })
}

export function buildCalendarDays({ year, month }, groupedEvents) {
  const firstOfMonth = new Date(Date.UTC(year, month, 1))
  const mondayOffset = (firstOfMonth.getUTCDay() + 6) % 7
  const gridStart = firstOfMonth.getTime() - mondayOffset * DAY_MS

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart + index * DAY_MS)
    const key = date.toISOString().slice(0, 10)
    const events = groupedEvents.get(key) || []
    const inMonth =
      date.getUTCFullYear() === year && date.getUTCMonth() === month
    return {
      key,
      day: date.getUTCDate(),
      inMonth,
      isWeekend: [0, 6].includes(date.getUTCDay()),
      events: inMonth ? events : [],
      interactive: inMonth && events.length > 0,
    }
  })
}

export function formatCalendarMonth({ year, month }) {
  return new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month, 1)))
}

export function formatCalendarDay(key) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${key}T00:00:00Z`))
}
