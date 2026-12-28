import { Section } from './ui.jsx'
import {
  TbTargetArrow as Target,
  TbTrendingUp as TrendingUp,
  TbCircuitBattery as Battery,
  TbSpeakerphone as Speakerphone,
  TbChevronDown as ChevronDown,
} from 'react-icons/tb'
import {
  ENERGY_COP31_ADDITIONS,
  ENERGY_COP31_CAVEAT,
  ENERGY_COP31_SOURCE,
} from '../content/energyCop31Briefing.js'

const BRIEFING_PRESENTATION = [
  {
    icon: Target,
    title: 'What we’re working on',
    summary:
      'Renewables, clean cooking, Article 6, and a just transition away from fossil fuels.',
  },
  {
    icon: TrendingUp,
    title: 'Ideas taking shape',
    summary:
      'Electrification, renewable energy targets, and youth participation in energy decisions.',
  },
  {
    icon: Battery,
    title: 'What needs to change',
    summary:
      'Grid infrastructure, storage, and the pace of energy-efficiency improvements.',
  },
  {
    icon: Speakerphone,
    title: 'Where to get involved',
    summary:
      'Negotiation rooms, the group’s framework, and the COP31 milestones, now closed.',
  },
]

export function EnergyGroupPanel() {
  return (
    <Section label="Inside the Energy WG">
      <p className="meta energySectionLead">
        Explore the group’s COP31 working notes. Open a topic for the full
        briefing.
      </p>
      <div className="energyBriefingGrid">
        {ENERGY_COP31_ADDITIONS.map((group, index) => {
          const { icon: Icon, title, summary } = BRIEFING_PRESENTATION[index]
          return (
            <details className="energyBriefingCard" key={group.label}>
              <summary>
                <span className="energyTopicIcon">
                  <Icon size={25} strokeWidth={1.5} aria-hidden />
                </span>
                <span className="energyTopicCopy">
                  <span className="energyTopicLabel">{group.label}</span>
                  <h3>{title}</h3>
                  <span className="energyTopicSummary">{summary}</span>
                  <span className="energyTopicToggle">
                    Full working notes <ChevronDown size={16} aria-hidden />
                  </span>
                </span>
              </summary>
              <ul>
                {group.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </details>
          )
        })}
      </div>
      <div className="energySourceNote">
        <p>{ENERGY_COP31_SOURCE}</p>
        <p>{ENERGY_COP31_CAVEAT}</p>
      </div>
    </Section>
  )
}
