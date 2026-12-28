import { A } from './ui.jsx'
import { groupNextStep } from '../lib/groupNextStep.js'
import {
  TbArrowRight as ArrowRight,
  TbArrowUpRight as ArrowUpRight,
} from 'react-icons/tb'

function StepLink({ link, variant }) {
  const className = `btn btn-${variant}`
  return link.href.startsWith('/') ? (
    <A href={link.href} className={className}>
      {link.label}
      <ArrowRight size={17} strokeWidth={1.75} aria-hidden />
    </A>
  ) : (
    <a href={link.href} className={className} target="_blank" rel="noreferrer">
      {link.label}
      <ArrowUpRight size={17} strokeWidth={1.75} aria-hidden />
    </a>
  )
}

/** Under the group's name: join it, or go to the workspace it opened. */
export function GroupNextStep({ group }) {
  const step = groupNextStep(group)
  return (
    <section
      className="card wgNextStep"
      data-done={step.done || undefined}
      aria-labelledby="wg-next-step"
    >
      <div className="wgNextStepCopy">
        <h2 id="wg-next-step">{step.title}</h2>
        <p className="meta">{step.body}</p>
      </div>
      <div className="wgNextStepActions">
        <StepLink link={step.primary} variant="primary" />
        {step.secondary && (
          <StepLink link={step.secondary} variant="secondary" />
        )}
      </div>
    </section>
  )
}
