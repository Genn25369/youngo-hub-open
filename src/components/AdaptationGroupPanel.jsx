import { A, Section } from './ui.jsx'
import {
  TbArrowRight as ArrowRight,
  TbPlayerPlay as Play,
  TbRipple as Ripple,
} from 'react-icons/tb'
import {
  ADAPTATION_TRACKS,
  ADAPTATION_SOURCES,
  ADAPTATION_CAVEAT,
} from '../content/adaptationGuide.js'

export function AdaptationGroupHero({ group, unlocked = true }) {
  return (
    <header className="adaptationHero">
      <div>
        <p className="adaptationEyebrow">
          <Ripple size={20} aria-hidden /> YOUNGO · Adaptation
        </p>
        <h1>{group.name}</h1>
        <p className="adaptationLead">
          Resilience that includes the next generation.
        </p>
        <p>
          Explore adaptation policy, connect global goals with country plans,
          and bring a youth perspective to the work.
        </p>
        <div className="adaptationActions">
          <A href="/workspace/adaptation" className="btn btn-primary">
            {unlocked ? 'Open workspace' : 'Start the introduction'}{' '}
            <ArrowRight size={18} aria-hidden />
          </A>
          {unlocked && (
            <A
              href="/workspace/adaptation?onboarding=1"
              className="btn btn-secondary"
            >
              <Play size={18} aria-hidden /> Rewatch the introduction
            </A>
          )}
        </div>
        <p className="metaMuted">
          Self-paced introduction · Member channels open after onboarding
        </p>
        {group.cadenceNote && <p className="metaMuted">{group.cadenceNote}</p>}
      </div>
      <aside
        className="adaptationField"
        aria-label="Adaptation connects people, planning, and resilience"
      >
        <Ripple size={64} strokeWidth={1} aria-hidden />
        <span>People at the centre</span>
        <strong>
          Understand risk.
          <br />
          Shape plans.
          <br />
          Build resilience.
        </strong>
        <p>
          From global goals
          <br />
          to local realities
        </p>
      </aside>
    </header>
  )
}

export function AdaptationGroupPanel() {
  return (
    <Section label="Inside the Adaptation WG">
      <div className="adaptationTracks">
        {ADAPTATION_TRACKS.map((track) => (
          <article className="adaptationTrack" key={track.id}>
            <span className="adaptationEyebrow">
              {track.number} · {track.question}
            </span>
            <h3>{track.title}</h3>
            <p>{track.summary}</p>
            <details>
              <summary>Explore this track</summary>
              <p>{track.detail}</p>
              <p className="adaptationTask">{track.task}</p>
              <a
                href={ADAPTATION_SOURCES[track.id].href}
                target="_blank"
                rel="noreferrer"
              >
                {ADAPTATION_SOURCES[track.id].label}
              </a>
            </details>
          </article>
        ))}
      </div>
      <article className="adaptationReading">
        <div>
          <p className="adaptationEyebrow">
            Reading room · 29 May 2026 · SB64 archive
          </p>
          <h3>Whose resilience counts?</h3>
          <p>
            A child-responsive and youth-inclusive lens on the GGA. This brief
            from UNICEF, UNFPA, Save the Children, Young Lives and YOUNGO
            explores meaningful inclusion on the road to COP32.
          </p>
          <a
            href={ADAPTATION_SOURCES.brief.href}
            target="_blank"
            rel="noreferrer"
          >
            {ADAPTATION_SOURCES.brief.label}{' '}
            <ArrowRight size={16} aria-hidden />
          </a>
        </div>
        <div>
          <h4>Bring one useful contribution</h4>
          <p>
            Prepare a cited reading note, compare a country plan, or help
            explain a negotiation topic. These are starting ideas: agree a task
            with the Contact Points and check live activities in the workspace.
          </p>
        </div>
      </article>
      <p className="metaMuted adaptationCaveat">{ADAPTATION_CAVEAT}</p>
    </Section>
  )
}
