export function GysBrandHero({ statement, actions = [] }) {
  const session = statement?.targetSession || 'COP'
  const year = statement?.year || ''
  return (
    <section className="gysBrand" aria-labelledby="gys-brand-title">
      <div className="gysBrandCopy">
        <p className="gysBrandKicker">
          A youth document for the UNFCCC {session}
        </p>
        <h1 id="gys-brand-title" className="gysBrandTitle">
          <span>The Global</span> <span className="gysBrandFlame">Youth</span>{' '}
          <span className="gysBrandWord">
            Statement
            <svg viewBox="0 0 320 18" aria-hidden="true">
              <path
                d="M6 12 C 60 4, 130 16, 190 9 S 290 5, 314 11"
                stroke="var(--gys-orange)"
                strokeWidth="7"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </span>{' '}
          {year ? <span className="gysBrandYear">{year}</span> : null}
        </h1>
        <p className="gysBrandTagline">People. Planet. Possibilities.</p>
        {statement?.intro ? (
          <p className="gysBrandLead">{statement.intro}</p>
        ) : null}
        {statement?.note ? (
          <p className="gysBrandNote">{statement.note}</p>
        ) : null}
        {actions.length ? (
          <div className="gysBrandActions">
            {actions.map((action) => (
              <a
                key={`${action.href}-${action.label}`}
                className={
                  action.primary
                    ? 'btn gysBrandPrimary'
                    : 'btn gysBrandSecondary'
                }
                href={action.href}
                {...(action.external
                  ? { target: '_blank', rel: 'noreferrer noopener' }
                  : {})}
              >
                {action.label}
              </a>
            ))}
          </div>
        ) : null}
      </div>
      <img
        className="gysBrandFlower"
        src="/gys-site/assets/flower-hero.webp"
        alt="Painted flame-flower from the official Global Youth Statement artwork"
        width="960"
        height="1328"
      />
    </section>
  )
}
