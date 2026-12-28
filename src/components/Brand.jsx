const LOGOS = {
  youngo: {
    src: '/brand/youngo-logo.png',
    darkSrc: '/brand/youngo-logo-dark.png',
    width: 336,
    height: 98,
  },
  hub: {
    src: '/brand/youngo-hub-logo.png',
    darkSrc: '/brand/youngo-hub-logo-dark.png',
    width: 768,
    height: 139,
  },
  // The Hub logo in a Santa hat, at the same letter size.
  christmas: {
    src: '/brand/youngo-hub-logo-christmas.png',
    darkSrc: '/brand/youngo-hub-logo-christmas-dark.png',
    width: 2066,
    height: 474,
  },
}

/**
 * A logo with a light and a dark-mode drawing. CSS shows the one that matches
 * html[data-theme], which the theme script sets before the first paint, so the
 * wrong logo never flashes.
 */
export function ThemedLogo({
  src,
  darkSrc,
  alt = '',
  className = '',
  ...props
}) {
  return (
    <>
      <img
        src={src}
        alt={alt}
        className={`brandLogoLight ${className}`.trim()}
        {...props}
      />
      <img
        src={darkSrc}
        alt=""
        className={`brandLogoDark ${className}`.trim()}
        {...props}
        onError={(event) => {
          // If the dark drawing cannot load, show the light one rather than a
          // broken-image icon.
          const img = event.currentTarget
          if (img.dataset.fallback) return
          img.dataset.fallback = 'light'
          img.src = src
        }}
      />
    </>
  )
}

export function Brand({
  constituencyOnly = false,
  plain = false,
  christmas = false,
}) {
  // The constituency's own logo never changes with the season.
  const festive = christmas && !constituencyOnly
  const logo = constituencyOnly
    ? LOGOS.youngo
    : festive
      ? LOGOS.christmas
      : LOGOS.hub

  return (
    <span
      className={`brandLockup${plain ? ' brandLockupPlain' : ''}`}
      data-brand={constituencyOnly ? 'youngo' : 'hub'}
      aria-hidden="true"
    >
      <span className="brandLogoPlate">
        <ThemedLogo
          src={logo.src}
          darkSrc={logo.darkSrc}
          className={festive ? 'is-christmas' : ''}
          width={logo.width}
          height={logo.height}
        />
      </span>
    </span>
  )
}
