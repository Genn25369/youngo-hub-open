import { Section } from './ui.jsx'
import { ENERGY_COP31_MEMBER_STEPS } from '../content/energyCop31Briefing.js'
import { TbArrowUpRight as ArrowUpRight } from 'react-icons/tb'

const STEP_LABELS = [
  'Connect with the group',
  'Contribute to the framework',
  'Work across groups',
  'Follow the technology agenda',
  'Help bring people together',
]

export function EnergyMemberSteps() {
  return (
    <Section label="COP31 cycle steps">
      <p className="meta">
        From the 4 October 2026 Energy briefing. Those dates have passed.
      </p>
      <ul className="energyMemberSteps">
        {ENERGY_COP31_MEMBER_STEPS.map((step, index) => (
          <li key={step}>
            <ArrowUpRight size={20} aria-hidden />
            <div>
              <h3>{STEP_LABELS[index]}</h3>
              <p>{step}</p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  )
}
