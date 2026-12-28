import { TbChristmasTree as ChristmasTree } from 'react-icons/tb'
import { useAccount } from '../lib/accountContext.jsx'
import {
  chooseChristmas,
  christmasCountdown,
  useChristmas,
} from '../lib/season.js'

/** Under Light and Dark, and as a compact emoji switch on Home, so members can
 *  turn the season off from where they first meet it. */
export function ChristmasSwitch({ compact = false }) {
  const { account } = useAccount()
  const christmas = useChristmas()
  if (!account || christmas === 'unavailable') return null
  const on = christmas === 'on'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Xmas theme"
      title={on ? 'Turn Christmas off' : 'Turn Christmas on'}
      className={`themeControlOption christmasSwitch${compact ? ' is-compact' : ''}`}
      onClick={() => chooseChristmas(!on)}
    >
      <span className="christmasSwitchEmoji" aria-hidden>
        🦞🎄🎅
      </span>
      {!compact && <span>Xmas</span>}
      <span className="christmasSwitchTrack" aria-hidden />
    </button>
  )
}

export function ChristmasCountdown({ now }) {
  const text = christmasCountdown(now)
  if (!text) return null
  return (
    <span className="christmasCountdown">
      <ChristmasTree size={16} strokeWidth={1.75} aria-hidden />
      {text}
    </span>
  )
}
