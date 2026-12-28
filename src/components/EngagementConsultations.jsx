import { fmtDual } from '../lib/time.js'
import { A } from './ui.jsx'
import { TbVideo as Video, TbCalendar as CalendarDays } from 'react-icons/tb'

/** Structured consultation meetings on an engagement announcement. */
export function EngagementConsultations({
  item,
  heading = 'Constituency consultations',
  className = '',
}) {
  const consultations = item?.consultations || []
  if (!consultations.length) return null
  const agenda = item?.agenda || []
  return (
    <div className={`engagementConsultations ${className}`.trim()}>
      <h4 className="engagementConsultationsTitle">{heading}</h4>
      <ul className="engagementConsultationList">
        {consultations.map((c) => (
          <li
            key={c.eventSlug || `${c.title}-${c.startsAt}`}
            className="engagementConsultation"
          >
            <div className="engagementConsultationCopy">
              <strong>{c.title}</strong>
              <span className="engagementConsultationWhen mono">
                {fmtDual(c.startsAt)}
              </span>
              {c.eventSlug && (
                <A href={`/calendar/${c.eventSlug}`} className="inlineLink">
                  <CalendarDays size={14} strokeWidth={1.75} aria-hidden />
                  Open in the calendar
                </A>
              )}
            </div>
            {c.register?.url && (
              <a
                className="btn btn-primary btn-sm"
                href={c.register.url}
                target="_blank"
                rel="noreferrer"
              >
                <Video size={16} strokeWidth={1.75} aria-hidden />
                {c.register.label || 'Register on Zoom'}
              </a>
            )}
          </li>
        ))}
      </ul>
      {agenda.length > 0 && (
        <div className="engagementAgenda">
          <p className="engagementAgendaLabel">Agenda</p>
          <ol>
            {agenda.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}
