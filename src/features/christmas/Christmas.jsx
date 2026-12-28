import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  endFlurry,
  flurryWaiting,
  newYearGreeting,
  snowsOn,
  useChristmas,
} from '../../lib/season.js'
import { LobsterSanta } from './LobsterSanta.jsx'
import { startSnow } from './snow.js'
import './christmas.css'

export { SnowyLobster } from './LobsterSanta.jsx'
export { TwelveGifts } from './TwelveGifts.jsx'

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
// Matches christmasGust in christmas.css.
const FLURRY_MS = 3200

function useReducedMotion() {
  return useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia(REDUCED_MOTION)
      media.addEventListener('change', listener)
      return () => media.removeEventListener('change', listener)
    },
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => true,
  )
}

function SnowCanvas({ mode, className }) {
  const canvas = useRef(null)
  useEffect(() => startSnow(canvas.current, mode), [mode])
  return <canvas ref={canvas} className={className} aria-hidden="true" />
}

function Flurry() {
  const [blowing, setBlowing] = useState(() => flurryWaiting())
  useEffect(() => {
    if (!blowing) return undefined
    const timer = setTimeout(() => {
      endFlurry()
      setBlowing(false)
    }, FLURRY_MS)
    return () => clearTimeout(timer)
  }, [blowing])
  return blowing ? (
    <SnowCanvas mode="flurry" className="christmasFlurry" />
  ) : null
}

export function Snow({ path }) {
  const still = useReducedMotion()
  if (still) return null
  return (
    <>
      {snowsOn(path) && <SnowCanvas mode="drift" className="christmasSnow" />}
      <Flurry />
    </>
  )
}

const BULBS = ['berry', 'gold', 'pine', 'ice']

function Bulb({ x, y, turn, index }) {
  return (
    <g
      className={`christmasBulb is-${BULBS[index % BULBS.length]}`}
      transform={`translate(${x} ${y}) rotate(${turn})`}
    >
      <circle className="christmasBulbGlow" cy="7" r="9" />
      <rect className="christmasBulbCap" x="-2" y="-1" width="4" height="4" />
      <path d="M0 2.5C4 4 4.4 9 0 13C-4.4 9 -4 4 0 2.5Z" />
    </g>
  )
}

// One long string of each kind, clipped to the space it hangs in.
const SWAG = 72
const DROP = 58
const across = Array.from({ length: 14 }, (_, i) => i)
const down = Array.from({ length: 36 }, (_, i) => i)

function LightsAcross() {
  return (
    <svg className="christmasLights is-across" aria-hidden="true">
      <path
        className="christmasWire"
        d={`M0 0${across.map(() => `q${SWAG / 2} 18 ${SWAG} 0`).join('')}`}
      />
      {across.map((i) => (
        <g key={i}>
          <Bulb x={i * SWAG + SWAG / 4} y={6.5} turn={-8} index={i * 2} />
          <Bulb x={i * SWAG + SWAG * 0.7} y={7.5} turn={8} index={i * 2 + 1} />
        </g>
      ))}
    </svg>
  )
}

function LightsDown() {
  return (
    <svg className="christmasLights is-down" aria-hidden="true">
      <path
        className="christmasWire"
        d={`M4 0${down
          .map((i) => `q${i % 2 ? -5 : 5} ${DROP / 2} 0 ${DROP}`)
          .join('')}`}
      />
      {down.map((i) => (
        <Bulb
          key={i}
          x={i % 2 ? 1.5 : 6.5}
          y={i * DROP + DROP / 2}
          turn={-35}
          index={i}
        />
      ))}
    </svg>
  )
}

export function Lights({ across: horizontal = false }) {
  return horizontal ? <LightsAcross /> : <LightsDown />
}

/** Crosses the strip above the Home title, again and again. */
export function SleighRide({ now }) {
  const still = useReducedMotion()
  const christmas = useChristmas()
  const [flying, setFlying] = useState(false)
  const track = useRef(null)
  const ready = !still && christmas === 'on'
  // On phones the strip can sit below the announcements, so the ride waits
  // until it is clear of the top and bottom bars, and pauses once it is gone.
  useEffect(() => {
    if (!ready) return undefined
    const view = new IntersectionObserver(
      ([entry]) =>
        setFlying((current) =>
          entry.intersectionRatio >= 0.9
            ? true
            : entry.isIntersecting && current,
        ),
      { rootMargin: '-90px 0px', threshold: [0, 0.9] },
    )
    view.observe(track.current)
    return () => view.disconnect()
  }, [ready])
  if (!ready) return null
  return (
    <div
      ref={track}
      className={`sleighTrack${flying ? ' is-flying' : ''}`}
      aria-hidden="true"
    >
      <LobsterSanta greeting={newYearGreeting(now)} />
    </div>
  )
}
