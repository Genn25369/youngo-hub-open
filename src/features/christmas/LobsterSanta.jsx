// A lobster Santa bringing gifts, pulled by three more lobsters. Colours come
// from the --christmas-* tokens through christmas.css.

function PullingLobster({ x, y }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path
        className="lobsterLine"
        d="M40 13C44 4 37 0 29 1M41 14C50 9 49 2 43 -1"
      />
      <path className="lobsterLine" d="M24 24L21 30M29 25L27 31M34 24L33 30" />
      <path
        className="lobsterFar"
        d="M37 21L44 25C44 21 48 19 52 20C51 21 51 23 52 23.5C54 23.5 55 23 56 22C56 28 49 31 44 27L36 24Z"
      />
      <g className="lobsterTail">
        <path
          className="lobsterFar"
          d="M8 19L-1 12C-4 15 -4 17 -2 19C-4 21 -4 24 -1 26Z"
        />
        <path className="lobsterShell" d="M8 19L-3 16.5C-5 18 -5 20 -3 21.5Z" />
        <path
          className="lobsterShell"
          d="M6 19C7 14.5 15 12.5 23 12V26C15 25.5 7 23.5 6 19Z"
        />
        <path
          className="lobsterSeam"
          d="M11 15.5Q9 19 11 22.5M15.5 14Q13.5 19 15.5 24M20 13Q18 19 20 25"
        />
      </g>
      <path
        className="lobsterShell"
        d="M20 19C20 11 27 9.5 33 11C39 12 42 15 42 18.5C42 23 36 26 30 26C24 26 20 24 20 19Z"
      />
      <path className="lobsterHarness" d="M28 10.5Q32 18 28 26" />
      <path
        className="lobsterShell"
        d="M37 18L45 16C44 10 49 6 55 7C53 9 52 11 53 12.5C55 13 57 12 59 10.5C60 18 52 22 46 19.5L38 21.5Z"
      />
      <circle className="lobsterEye" cx="37.5" cy="10.5" r="2.9" />
      <circle className="lobsterPupil" cx="38.5" cy="10.5" r="1.4" />
    </g>
  )
}

export function Gift({ x, y, width, height, tone }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect
        className={`gift is-${tone}`}
        width={width}
        height={height}
        rx="1.2"
      />
      <path
        className={`giftRibbon is-${tone}`}
        d={`M${width / 2} 0V${height}M0 ${height / 2}H${width}`}
      />
      <path
        className={`giftRibbon is-${tone}`}
        d={`M${width / 2} 0C${width / 2 - 7} -6 ${width / 2 - 6} 1 ${width / 2} 0C${width / 2 + 6} 1 ${width / 2 + 7} -6 ${width / 2} 0`}
      />
    </g>
  )
}

function SantaLobster() {
  return (
    <g>
      {/* The waving claw sits behind the body. */}
      <path className="lobsterFar" d="M45 35L38 26L41 23L49 32Z" />
      <path
        className="lobsterShell"
        d="M41 27C33 26 30 18 34 12C35 15 37 16 38.5 15.5C39.5 14 39 11 38 9.5C46 11 48 21 41 27Z"
      />
      <path
        className="lobsterLine"
        d="M53 15C48 8 42 6 37 6M62 15C67 9 72 8 76 10"
      />
      <path
        className="lobsterShell"
        d="M44 48C43 34 48 29 57 29C66 29 71 34 70 48Z"
      />
      <path className="santaBelt" d="M44 42H70.5" />
      <path
        className="lobsterShell"
        d="M46 23C46 16 51 13.5 57.5 13.5C64 13.5 69 16 69 23C69 30 64 34 57.5 34C51 34 46 30 46 23Z"
      />
      <path
        className="hatTrim"
        d="M47.5 25C50 23 54 24 57.5 26C61 24 65 23 67.5 25C68 33 63 39 57.5 41C52 39 47 33 47.5 25Z"
      />
      <circle className="lobsterEye" cx="53" cy="18" r="3.5" />
      <circle className="lobsterEye" cx="62.5" cy="18" r="3.5" />
      <circle className="lobsterPupil" cx="54" cy="18" r="1.7" />
      <circle className="lobsterPupil" cx="63.5" cy="18" r="1.7" />
      <path
        className="hatRed"
        d="M48.5 12C50 4 56 -1 62 0C56 3 63 8 66.5 12Z"
      />
      <rect
        className="hatTrim"
        x="46.5"
        y="10.5"
        width="22"
        height="4.5"
        rx="2.2"
      />
      <circle className="hatTrim" cx="62.5" cy="0.8" r="2.6" />
      {/* The other claw holds the reins. */}
      <path
        className="lobsterShell"
        d="M66 36L75 35C74 29 79 25 85 26.5C83 28 82.5 30 83.5 31.5C85.5 32 87.5 31 89 29.5C90 37 82 41 76 38.5L67 41Z"
      />
    </g>
  )
}

/** Towed behind the sleigh, so it reads left to right as it passes. */
function Pennant({ text }) {
  return (
    <g>
      <path className="sleighRein" d="M-22 32Q-12 38 -1 34" />
      <path
        className="pennant"
        d="M-22 20Q-50 14 -76 20T-134 20L-126 32L-134 44Q-104 50 -76 44T-22 44Z"
      />
      <text className="pennantText" x="-75" y="37" textAnchor="middle">
        {text}
      </text>
    </g>
  )
}

/** Santa sitting in a snowdrift, for pages with nothing else to show. */
export function SnowyLobster() {
  return (
    <svg className="snowyLobster" viewBox="14 -6 90 62" aria-hidden="true">
      <SantaLobster />
      <path
        className="hatTrim"
        d="M16 53C22 44 32 46 40 43S56 40 66 43S88 43 102 53Z"
      />
    </svg>
  )
}

export function LobsterSanta({ greeting = null }) {
  return (
    <svg
      className={`sleigh${greeting ? ' has-pennant' : ''}`}
      viewBox={greeting ? '-138 -5 444 72' : '-6 -5 312 72'}
      aria-hidden="true"
    >
      {greeting && <Pennant text={greeting} />}
      <path className="sleighRein" d="M84 34Q100 44 124 36T180 28T244 22" />
      <Gift x={6} y={22} width={17} height={18} tone="gold" />
      <Gift x={23} y={27} width={18} height={14} tone="ice" />
      <Gift x={14} y={9} width={13} height={13} tone="berry" />
      <SantaLobster />
      <path
        className="sleighBody"
        d="M-2 24C-4 42 1 54 16 54H66C80 54 88 46 85 33L77 37C74 45 64 45 54 42C42 38 30 43 18 39C9 36 8 26 -2 24Z"
      />
      <path
        className="sleighTrim"
        d="M3 37C6 42 11 44.5 18 45C30 48 42 43 54 47C64 50 74 49 80 42"
      />
      <path
        className="sleighRunner"
        d="M16 54V61M62 54V61M0 61H72C84 61 89 54 84 49"
      />
      <PullingLobster x={104} y={19} />
      <PullingLobster x={172} y={12} />
      <PullingLobster x={240} y={5} />
    </svg>
  )
}
