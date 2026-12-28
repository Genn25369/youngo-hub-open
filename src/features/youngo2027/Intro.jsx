import { Brand } from '../../components/Brand.jsx'
import { A, Button } from '../../components/ui.jsx'
import { useApi } from '../../lib/api.js'
import { consultationEntry } from '../../../shared/youngo2027.js'
import {
  ConsultationStatus,
  ConsultationTimeline,
  WorkplanLink,
  consultationStatus,
  useConsultationWindowRefresh,
} from './Status.jsx'
import { INTRO } from './copy.js'

export function Youngo2027Intro({ destination }) {
  const { data, error, retry } = useApi('/youngo-2027', [], {
    publicRead: true,
  })
  const cycle = data?.cycle
  useConsultationWindowRefresh(cycle, retry)
  const phase = cycle && consultationStatus(cycle)
  const canPrepare = !phase || phase === 'draft' || phase === 'open'
  const showWorkplan = Boolean(cycle?.workplanUrl && phase === 'published')
  return (
    <main className="y27Public">
      <div className="y27PublicInner">
        <A href="/about" className="y27PublicBrand" aria-label="About YOUNGO">
          <Brand />
        </A>
        <header className="y27Heading">
          <h1>
            {canPrepare
              ? 'Shape YOUNGO’s 2027 workplan'
              : 'YOUNGO’s 2027 workplan'}
          </h1>
          {canPrepare && <p>{INTRO}</p>}
        </header>

        {cycle ? (
          <ConsultationStatus cycle={cycle} />
        ) : (
          <div className="y27Banner">
            <p className="meta" role="status">
              {error
                ? 'Consultation dates are temporarily unavailable.'
                : 'Loading consultation dates…'}
            </p>
            {error && (
              <Button sm onClick={retry}>
                Retry
              </Button>
            )}
          </div>
        )}

        <div className="y27PublicActions">
          {cycle && <WorkplanLink cycle={cycle} />}
          {phase !== 'archived' && (
            <>
              <A
                className={
                  'btn ' + (showWorkplan ? 'btn-secondary' : 'btn-primary')
                }
                href={consultationEntry('/signin', destination)}
              >
                {phase === 'open'
                  ? 'Sign in to take part'
                  : canPrepare
                    ? 'Sign in to YOUNGO Hub'
                    : 'Sign in to view the consultation'}
              </A>
              {canPrepare && (
                <>
                  <A
                    className="btn btn-ghost"
                    href={consultationEntry('/join', destination)}
                  >
                    Create a Hub account
                  </A>
                  <p className="meta">
                    New members complete the membership course before taking
                    part.
                  </p>
                </>
              )}
            </>
          )}
        </div>
        {cycle && <ConsultationTimeline cycle={cycle} />}
      </div>
    </main>
  )
}
