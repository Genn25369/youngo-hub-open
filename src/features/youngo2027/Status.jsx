import { useEffect, useEffectEvent, useState } from 'react'
import { TbCheck as Check } from 'react-icons/tb'
import { FeedbackHeading } from '../../components/FeedbackButton.jsx'
import {
  isOpenForInput,
  isPublicWorkplanUrl,
  PHASE_LABELS,
} from '../../../shared/youngo2027.js'
import { fmtDay, fmtMoment } from '../../lib/time.js'
import { PREVIEW_NOTE } from './copy.js'

function localDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function deadline(iso) {
  const { day, localTime, localZone, utcTime, isUtc } = fmtMoment(iso)
  const local = day + ' at ' + localTime + ' ' + localZone
  return isUtc
    ? local
    : local + ' (' + fmtDay(iso, 'UTC') + ' at ' + utcTime + ' UTC)'
}

export function useConsultationWindowRefresh(cycle, refresh) {
  const { phase, opensAt, closesAt } = cycle || {}
  const [, setRevision] = useState(0)
  const onBoundary = useEffectEvent(() => {
    setRevision((revision) => revision + 1)
    refresh()
  })
  useEffect(() => {
    if (phase !== 'open') return
    const now = Date.now()
    // The closing instant itself still accepts input.
    const boundaries = [Date.parse(opensAt), Date.parse(closesAt) + 1]
      .filter((time) => time > now)
      .sort((a, b) => a - b)
    let timer
    function schedule() {
      if (!boundaries.length) return
      const delay = Math.min(
        Math.max(0, boundaries[0] - Date.now()),
        2_147_483_647,
      )
      timer = window.setTimeout(() => {
        const reached = boundaries.filter((time) => time <= Date.now()).length
        if (reached) {
          boundaries.splice(0, reached)
          onBoundary()
        }
        schedule()
      }, delay)
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [phase, opensAt, closesAt])
}

export function consultationStatus(cycle) {
  if (cycle.phase === 'published' && !isPublicWorkplanUrl(cycle.workplanUrl))
    return 'decided'
  if (cycle.phase !== 'open' || isOpenForInput(cycle)) return cycle.phase
  return cycle.opensAt && Date.now() < new Date(cycle.opensAt)
    ? 'draft'
    : 'closed'
}

export function ConsultationStatus({ cycle, access }) {
  const phase = consultationStatus(cycle)
  const preview = access?.preview
  const upcoming = cycle.opensAt && Date.now() < new Date(cycle.opensAt)
  const closing = cycle.closesAt
  const messages = {
    draft: upcoming ? (
      <>
        Scheduled to open <strong>{deadline(cycle.opensAt)}</strong>
      </>
    ) : (
      'The opening date will be confirmed here.'
    ),
    open: closing && (
      <>
        Submit by <strong>{deadline(closing)}</strong>
      </>
    ),
    closed: closing && (
      <>
        Input closed <strong>{deadline(closing)}</strong>
      </>
    ),
    council_drafting:
      'The Council is drafting the workplan using the consultation input.',
    decided: 'The Council has decided. The workplan will be posted here.',
    published: cycle.publishedAt && (
      <>
        Published <strong>{localDate(cycle.publishedAt)}</strong>
      </>
    ),
  }

  return (
    <div className={preview ? 'y27Banner y27Preview' : 'y27Banner'}>
      <div className="y27Phase">
        <span
          className={
            'y27PhaseDot' + (phase === 'open' ? ' y27PhaseDotOpen' : '')
          }
          aria-hidden="true"
        />
        <strong>
          {preview ? 'Council preview' : PHASE_LABELS[phase] || 'Input closed'}
        </strong>
      </div>
      {messages[phase] && <p className="meta">{messages[phase]}</p>}
      {preview && <p className="meta">{PREVIEW_NOTE}</p>}
      {phase === 'open' && access && !access.canWrite && (
        <p className="meta">
          You can read consultation input with your current access.
        </p>
      )}
    </div>
  )
}

export function ConsultationTimeline({ cycle }) {
  const steps = [
    ['open', 'Consultation', [cycle.opensAt, cycle.closesAt]],
    ['council_drafting', 'Council drafting', [cycle.councilDraftDue]],
    ['decided', 'Council decision', [cycle.decisionDue]],
    ['published', 'Publication', [cycle.publishedAt]],
  ]
  const phase = consultationStatus(cycle)
  const current = steps.findIndex(([key]) => key === phase)
  const active = Math.max(0, current)
  return (
    <section className="y27Timeline" aria-labelledby="y27-timeline-title">
      <FeedbackHeading id="y27-timeline-title" title="Consultation timeline" />
      <ol>
        {steps.map(([key, label, dates], index) => {
          const currentStep = phase !== 'archived' && index === active
          const complete =
            index < active ||
            (phase === 'archived' && index === 3 && cycle.publishedAt)
          let detail = dates.filter(Boolean).map(localDate).join(' – ')
          if ((index === 1 || index === 2) && detail) detail = 'Due ' + detail
          if (index === 3 && !detail && phase !== 'archived') {
            detail = cycle.publicationDue
              ? 'Proposed for ' +
                new Date(cycle.publicationDue).toLocaleDateString(undefined, {
                  dateStyle: 'medium',
                  timeZone: 'UTC',
                })
              : 'After the Council decision'
          }
          return (
            <li key={key} aria-current={currentStep ? 'step' : undefined}>
              <span className="y27Milestone" aria-hidden="true">
                {complete && <Check size={14} />}
              </span>
              <div>
                <h3>{label}</h3>
                <p className="meta">{detail || 'Date to be confirmed'}</p>
                {currentStep && (
                  <span className="y27Current">
                    {phase === 'draft'
                      ? 'Up next'
                      : phase === 'closed'
                        ? 'Input closed'
                        : 'Current phase'}
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export function WorkplanLink({ cycle }) {
  const published =
    cycle.phase === 'published' ||
    (cycle.phase === 'archived' && Boolean(cycle.publishedAt))
  if (!published || !isPublicWorkplanUrl(cycle.workplanUrl)) return null
  return (
    <a className="btn btn-primary" href={cycle.workplanUrl}>
      Read the 2027 workplan
    </a>
  )
}
