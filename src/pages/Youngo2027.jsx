import { useCallback, useEffect, useRef, useState } from 'react'
import { TbCompass as Compass } from 'react-icons/tb'
import { A, Button, PageHeader } from '../components/ui.jsx'
import { apiGet } from '../lib/api.js'
import { navigate, usePath } from '../lib/router.js'
import { YOUNGO_2027_PATH } from '../../shared/youngo2027.js'
import { INTRO, PRIVACY } from '../features/youngo2027/copy.js'
import { ConsultationForm } from '../features/youngo2027/Form.jsx'
import { ProposalsBoard } from '../features/youngo2027/Proposals.jsx'
import { CallSchedule, FacilitatorDesk } from '../features/youngo2027/Calls.jsx'
import { ModerationDesk } from '../features/youngo2027/Moderation.jsx'
import { AdminPanel, ExportPanel } from '../features/youngo2027/Admin.jsx'
import {
  ConsultationStatus,
  ConsultationTimeline,
  WorkplanLink,
  consultationStatus,
  useConsultationWindowRefresh,
} from '../features/youngo2027/Status.jsx'

const MEMBER_SECTIONS = [
  ['', 'Overview'],
  ['input', 'Your input'],
  ['proposals', 'Proposals'],
  ['calls', 'Calls'],
]

function sectionPath(section) {
  return section ? YOUNGO_2027_PATH + '/' + section : YOUNGO_2027_PATH
}

function Overview({ data }) {
  const { access, cycle, tally } = data
  const submitted = Boolean(data.participant?.submittedAt)
  return (
    <div className="stack">
      <WorkplanLink cycle={cycle} />
      {access.canWrite && (
        <div
          className="y27Actions"
          data-feedback-section="how-to-take-part"
          data-feedback-title="How to take part"
        >
          <A className="btn btn-primary" href={sectionPath('input')}>
            {submitted ? 'Edit your input' : 'Submit priorities'}
          </A>
          <A className="btn btn-secondary" href={sectionPath('proposals')}>
            Browse proposals
          </A>
          <A className="btn btn-secondary" href={sectionPath('calls')}>
            Find a consultation call
          </A>
        </div>
      )}
      <ConsultationTimeline cycle={cycle} />
      {tally && !tally.suppressed && (
        <p
          className="meta"
          data-feedback-section="so-far"
          data-feedback-title="So far"
        >
          {tally.respondents} members have shared their priorities.
        </p>
      )}
      <details className="y27Privacy">
        <summary data-feedback-section="privacy-and-attribution">
          Privacy and attribution
        </summary>
        <p>
          {PRIVACY}{' '}
          <a href="mailto:contact@youngohub.org">Contact the Hub team</a>.
        </p>
      </details>
    </div>
  )
}

export function Youngo2027({ slug = '' }) {
  const path = usePath()
  const [overview, setData] = useState(null)
  const [error, setError] = useState('')
  const previousPath = useRef(path)
  const sectionHeading = useRef(null)
  const load = useCallback(() => {
    setError('')
    apiGet('/member/youngo-2027')
      .then(setData)
      .catch((e) => setError(e.message))
  }, [])
  useEffect(load, [load])
  useEffect(() => {
    if (path === previousPath.current) return
    previousPath.current = path
    sectionHeading.current?.focus({ preventScroll: true })
  }, [path])

  const cycle = overview?.cycle
  useConsultationWindowRefresh(cycle, load)
  const phase = cycle && consultationStatus(cycle)
  const data =
    phase === 'closed' && overview.access.canWrite
      ? { ...overview, access: { ...overview.access, canWrite: false } }
      : overview
  const access = data?.access
  const canPrepare = !phase || phase === 'draft' || phase === 'open'
  const staffSections = access
    ? [
        access.canFacilitate && ['facilitate', 'Log call input'],
        access.canModerate && ['moderate', 'Moderation'],
        access.canExport && ['export', 'Export'],
        access.canManage && ['admin', 'Admin'],
      ].filter(Boolean)
    : []
  const sections = [...MEMBER_SECTIONS, ...staffSections]
  const current =
    access?.canSee &&
    (sections.find(([key]) => key === slug) ||
      (slug === 'tags' &&
        access.canWrite && ['tags', 'Confirm your consultation tags']))
  const selected = current?.[0] || ''
  const showForm = selected === 'input' || selected === 'tags'
  const sectionNav = ([key, label]) => (
    <A
      key={key}
      href={sectionPath(key)}
      aria-current={selected === key ? 'page' : undefined}
    >
      {label}
    </A>
  )
  const setCalls = (update) =>
    setData((currentData) => ({
      ...currentData,
      calls: typeof update === 'function' ? update(currentData.calls) : update,
    }))

  return (
    <div className="stack y27Page">
      <div ref={selected ? undefined : sectionHeading} tabIndex={-1}>
        <PageHeader
          title={
            canPrepare
              ? 'Shape YOUNGO’s 2027 workplan'
              : 'YOUNGO’s 2027 workplan'
          }
          icon={Compass}
          description={!selected && canPrepare ? INTRO : undefined}
        />
      </div>
      {error && (
        <div className="y27Row" role="alert">
          <span className="y27Error">{error}</span>
          <Button sm onClick={load}>
            Retry
          </Button>
        </div>
      )}
      {!data && !error && (
        <p role="status" className="meta">
          Loading consultation…
        </p>
      )}
      {data && (
        <>
          <ConsultationStatus cycle={cycle} access={access} />

          {access.canSee && (
            <div className="y27Navigation">
              <nav className="y27Tabs" aria-label="Consultation sections">
                {MEMBER_SECTIONS.map(sectionNav)}
              </nav>
              {staffSections.length > 0 && (
                <nav
                  className="y27Tabs y27StaffNav"
                  aria-label="Consultation staff tools"
                >
                  {staffSections.map(sectionNav)}
                </nav>
              )}
            </div>
          )}

          {selected && (
            <h2
              ref={sectionHeading}
              tabIndex={-1}
              className="y27SectionTitle"
              data-feedback-section={selected}
            >
              {selected === 'calls' ? 'Consultation calls' : current[1]}
            </h2>
          )}

          {!selected && <Overview data={data} />}
          {access.canSee && (
            <>
              {showForm && (
                <ConsultationForm
                  data={data}
                  tagsOnly={selected === 'tags'}
                  onSaved={setData}
                  onTagsConfirmed={() => navigate(sectionPath('proposals'))}
                />
              )}
              <div hidden={selected !== 'proposals'}>
                <ProposalsBoard data={data} active={selected === 'proposals'} />
              </div>
            </>
          )}
          {selected === 'calls' && (
            <CallSchedule data={data} onCalls={setCalls} />
          )}
          {selected === 'facilitate' && (
            <FacilitatorDesk data={data} onCalls={setCalls} />
          )}
          {selected === 'moderate' && <ModerationDesk />}
          {selected === 'export' && <ExportPanel />}
          {selected === 'admin' && (
            <AdminPanel
              data={data}
              reload={load}
              onCycle={(next) => {
                setData((d) => ({ ...d, cycle: next }))
                load()
              }}
              onCalls={setCalls}
            />
          )}
        </>
      )}
    </div>
  )
}
