import { useEffect, useState } from 'react'
import { countdown } from '../lib/time.js'
import { A } from './ui.jsx'

/** SB66 opens 7 June 2027, 10:00 Europe/Berlin (CEST). Source: unfccc.int/conference/first-sessional-period-2027. */
export const SB66_OPENS_AT = '2027-06-07T08:00:00Z'

function pad(n) {
  return String(n).padStart(2, '0')
}

export function useUtcClock(tickMs = 1000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), tickMs)
    return () => window.clearInterval(id)
  }, [tickMs])
  return now
}

export function formatUtcClock(date) {
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`
}

export function MissionStatusBar({ station, liveLabel, right }) {
  const now = useUtcClock()
  return (
    <div className="mcStatusBar" role="status">
      <div className="mcStatusLeft">
        <span className="mcStatusTag">SB66 · BONN</span>
        {station && <span className="mcStatusStation">{station}</span>}
        {/* The pulsing pill means something is genuinely live — never a page name. */}
        {liveLabel && (
          <span className="mcLivePill">
            <span className="mcLiveDot" aria-hidden />
            {liveLabel}
          </span>
        )}
      </div>
      <div className="mcStatusRight">
        {right}
        <span className="mcClock mono">{formatUtcClock(now)}</span>
      </div>
    </div>
  )
}

export function MissionCountdown({
  iso = SB66_OPENS_AT,
  label = 'Days to SB66 · Bonn',
  compact = false,
}) {
  const now = useUtcClock(compact ? 60000 : 1000)
  const target = new Date(iso)
  const ms = Math.max(0, target - now)
  const totalSec = Math.floor(ms / 1000)
  const days = Math.floor(totalSec / 86400)
  const hours = Math.floor((totalSec % 86400) / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  const remaining = countdown(iso, now)

  return (
    <div
      className={`mcCountdown${compact ? ' mcCountdownCompact' : ''}`}
      aria-live={compact ? undefined : 'polite'}
    >
      <p className="mcEyebrow">{label}</p>
      <div className="mcCountdownRow">
        <span className="mcCountdownDays mono">{days}</span>
        <span className="mcCountdownUnit">days</span>
        {!compact && (
          <span className="mcCountdownHms mono">
            {pad(hours)}:{pad(mins)}:{pad(secs)}
          </span>
        )}
      </div>
      {!compact && (
        <p className="mcCountdownMeta mono">{remaining.label} remaining</p>
      )}
    </div>
  )
}

export function MissionMetric({ value, label, tone, href, icon: Icon }) {
  const className = `mcMetric${tone ? ` mcMetric-${tone}` : ''}${
    href ? ' mcMetricLink' : ''
  }`
  const inner = (
    <>
      {Icon ? (
        <Icon
          className="mcMetricIcon"
          size={16}
          strokeWidth={1.75}
          aria-hidden
        />
      ) : null}
      <strong className="mono">{value}</strong>
      <span>{label}</span>
    </>
  )
  if (href) {
    return (
      <A href={href} className={className}>
        {inner}
      </A>
    )
  }
  return <div className={className}>{inner}</div>
}

export function MissionMonogram({ children }) {
  return <span className="mcMonogram">{children}</span>
}
