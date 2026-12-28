import { A } from './ui.jsx'
import {
  TbArrowRight as ArrowRight,
  TbPlayerPlay as Play,
  TbBolt as Bolt,
} from 'react-icons/tb'

/** A small energy-system illustration, rather than unrelated stock photography. */
function EnergyLandscape() {
  return (
    <svg
      className="energyLandscape"
      viewBox="0 0 460 300"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="340" cy="76" r="38" className="energySun" />
      <path
        d="M0 240Q100 150 230 220T460 205V300H0Z"
        className="energyHillBack"
      />
      <path
        d="M0 276Q125 205 260 259T460 238V300H0Z"
        className="energyHillFront"
      />
      <g
        className="energyStructure"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M280 230V115m0 0-12-66m12 66 58 30m-58-30-50 35M380 242V165m0 0-8-46m8 46 40 20m-40-20-34 24" />
        <circle cx="280" cy="115" r="6" />
        <circle cx="380" cy="165" r="5" />
        <path d="m56 216 18-54h104l-18 54Zm9-27h104m-60-27-18 54m53-54-18 54m-43 0v19m61-19v19" />
        <path d="M188 239h33v-47h-33Zm10-55h12m-12 42h12m-12-10h12" />
      </g>
      <path
        d="M142 244h43m38 0h45m20 0h61"
        className="energyConnection"
        strokeWidth="2"
        strokeDasharray="4 6"
      />
    </svg>
  )
}

export function EnergyGroupHero({ group, unlocked = true }) {
  return (
    <header className="energyHero">
      <div className="energyHeroCopy">
        <p className="energyEyebrow">
          <Bolt size={17} aria-hidden /> YOUNGO working group
        </p>
        <h1>{group.name}</h1>
        <p className="energyHeroLead">{group.focusLine}</p>
        <p className="energyHeroDescription">
          Bring youth voices into energy policy. Explore the priorities, find
          your people, and take part in the work towards a just energy
          transition.
        </p>
        <div className="energyHeroActions">
          <A href={`/workspace/${group.slug}`} className="btn btn-primary">
            {unlocked ? 'Open workspace' : 'Start the introduction'}{' '}
            <ArrowRight size={18} aria-hidden />
          </A>
          {unlocked && (
            <A
              href={`/workspace/${group.slug}?onboarding=1`}
              className="btn btn-secondary"
            >
              <Play size={18} aria-hidden /> Rewatch the introduction
            </A>
          )}
        </div>
        <p className="energyHeroHint">
          Self-paced slides · Available whenever you need a refresher
        </p>
        {group.cadenceNote && <p className="metaMuted">{group.cadenceNote}</p>}
      </div>
      <div className="energyHeroVisual">
        <EnergyLandscape />
        <div className="energyLandscapeCaption">
          <span>Renewables</span>
          <span>Electrification</span>
          <span>Energy justice</span>
        </div>
      </div>
    </header>
  )
}
