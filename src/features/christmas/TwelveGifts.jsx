import { useState } from 'react'
import { A } from '../../components/ui.jsx'
import { giftOpensOn, twelveGifts } from '../../lib/season.js'
import { GIFTS } from './gifts.js'
import { Gift } from './LobsterSanta.jsx'

const STORAGE_KEY = 'youngo-hub:christmas-gifts'
// No red boxes: the lobster inside is red.
const TONES = ['pine', 'gold', 'ice']

function readOpened(year) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return saved?.year === year && Array.isArray(saved.opened)
      ? saved.opened
      : []
  } catch {
    return []
  }
}

function saveOpened(year, opened) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ year, opened }))
  } catch {
    // The gifts still open for this visit when storage is unavailable.
  }
}

const longDay = (date) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' }).format(
    date,
  )

function status({ ready, year, opened }) {
  if (ready === 0) return 'The first one opens on Christmas Day.'
  if (
    Array.from({ length: ready }, (_, i) => i + 1).some((n) => !opened.has(n))
  )
    return 'You have a gift to open.'
  if (ready === GIFTS.length)
    return 'You opened all twelve. Thank you for being part of YOUNGO.'
  return `The next one opens on ${longDay(giftOpensOn(ready + 1, year))}.`
}

function GiftArt({ tone, open }) {
  return (
    <svg viewBox="0 0 32 34" aria-hidden="true">
      {open && (
        <g className="giftPeek">
          <path
            className="lobsterLine"
            d="M12 8C10 4 7 3 5 4M20 8C22 4 25 3 27 4"
          />
          <path
            className="lobsterShell"
            d="M7 21C7 10 11 7 16 7S25 10 25 21Z"
          />
          <circle className="lobsterEye" cx="12.5" cy="12.5" r="2.6" />
          <circle className="lobsterEye" cx="19.5" cy="12.5" r="2.6" />
          <circle className="lobsterPupil" cx="13" cy="12.5" r="1.3" />
          <circle className="lobsterPupil" cx="19" cy="12.5" r="1.3" />
        </g>
      )}
      {open ? (
        <rect
          className={`gift is-${tone}`}
          x="4"
          y="18"
          width="24"
          height="15"
          rx="1.5"
        />
      ) : (
        <Gift x={4} y={11} width={24} height={22} tone={tone} />
      )}
    </svg>
  )
}

/** One small thing to do each day from 25 December to 5 January. A gift that
 *  was missed can still be opened later. */
export function TwelveGifts({ now }) {
  const season = twelveGifts(now)
  const year = season?.year
  const [opened, setOpened] = useState(() => new Set(readOpened(year)))
  const [selected, setSelected] = useState(null)
  if (!season) return null
  const { ready } = season
  const open = (n) => {
    setSelected(n)
    if (opened.has(n)) return
    const next = new Set(opened).add(n)
    setOpened(next)
    saveOpened(year, [...next])
  }
  const gift = selected && GIFTS[selected - 1]
  return (
    <section className="railPanel twelveGifts" aria-labelledby="gifts-title">
      <div className="railPanelHead">
        <h2 id="gifts-title">Twelve days of YOUNGO</h2>
      </div>
      <ol className="giftGrid">
        {GIFTS.map((_, i) => {
          const n = i + 1
          const locked = n > ready
          const isOpen = opened.has(n) && !locked
          return (
            <li key={n}>
              <button
                type="button"
                className={`giftButton${!locked && !isOpen ? ' is-ready' : ''}`}
                disabled={locked}
                aria-pressed={locked ? undefined : selected === n}
                aria-label={
                  locked
                    ? `Gift ${n}, opens on ${longDay(giftOpensOn(n, year))}`
                    : `Gift ${n}, ${isOpen ? 'opened' : 'ready to open'}`
                }
                onClick={() => open(n)}
              >
                <GiftArt tone={TONES[i % TONES.length]} open={isOpen} />
                {n}
              </button>
            </li>
          )
        })}
      </ol>
      <div className="giftNote" aria-live="polite">
        {gift ? (
          <>
            <p>
              <strong>{gift.title}</strong>
              {gift.body}
            </p>
            <A href={gift.href} className="btn btn-secondary btn-sm">
              {gift.action}
            </A>
          </>
        ) : (
          <p>{status({ ready, year, opened })}</p>
        )}
      </div>
    </section>
  )
}
