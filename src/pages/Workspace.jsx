import { useCallback, useEffect, useState } from 'react'
import { apiPost } from '../lib/api.js'
import { useApi } from '../lib/api.js'
import {
  A,
  Button,
  Async,
  Section,
  ErrorCard,
  Skeletons,
  PageHeader,
} from '../components/ui.jsx'
import { GroupSpaceBar } from '../components/GroupSpaceBar.jsx'
import { GroupResourceGroups } from './GroupDetail.jsx'
import { usePlatform, formatDate } from '../features/platform/api.ts'
import { EventCard, SubmissionCard, ContactCard } from '../components/cards.jsx'
import { DestinationIcon } from '../components/DestinationLink.jsx'
import { WgActivityCard } from '../components/WgActivityCard.jsx'
import { CollectiveBriefing } from '../components/CollectiveBriefing.jsx'
import { EnergyMemberSteps } from '../components/EnergyMemberSteps.jsx'
import { getWgOnboarding } from '../content/wgOnboarding.js'
import { getWgSelfPaced } from '../content/jtOnboardingCourse.js'
import { deckStyle } from '../content/wgDeckBrand.js'
import { WgSelfPaced } from '../components/WgSelfPaced.jsx'
import {
  TbArrowUpRight as ArrowUpRight,
  TbCircleCheck as CheckCircle2,
  TbLock as Lock,
  TbLockOpen as Unlock,
  TbPlayerPlay as Play,
} from 'react-icons/tb'

function GroupTasks({ slug }) {
  const { data, error, loading } = usePlatform('/overview')
  const tasks =
    data?.tasks.filter((t) => t.bodyId === slug && t.status !== 'done') || []
  return (
    <Section
      label="Tasks and deadlines"
      action={
        <A className="inlineLink" href="/work">
          All tasks
        </A>
      }
    >
      {loading ? (
        <p role="status">Loading tasks…</p>
      ) : error ? (
        <p role="alert">Could not load group tasks.</p>
      ) : tasks.length ? (
        <ul className="profileList">
          {tasks.map((t) => (
            <li key={t.id}>
              <strong>{t.title}</strong> ·{' '}
              {t.dueAt ? formatDate(t.dueAt) : 'No deadline'}
            </li>
          ))}
        </ul>
      ) : (
        <p className="meta">No active group tasks.</p>
      )}
    </Section>
  )
}

export function Workspace({ slug }) {
  return <GroupWorkspace key={slug} slug={slug} />
}

function GroupWorkspace({ slug }) {
  const groupQuery = useApi(`/groups/${encodeURIComponent(slug)}`, [slug])
  const workspaceQuery = useApi(
    `/member/workspace/${encodeURIComponent(slug)}`,
    [slug],
  )
  const [saveError, setSaveError] = useState(null)
  const state = {
    progress: workspaceQuery.data?.progress,
    activities: workspaceQuery.data?.activities || [],
    loading: workspaceQuery.loading,
    error: workspaceQuery.error || saveError,
  }
  const [presentationOk, setPresentationOk] = useState(false)
  const [rulesOk, setRulesOk] = useState(false)
  const [courseDone, setCourseDone] = useState(false)
  const [reviewing, setReviewing] = useState(
    () => new URLSearchParams(window.location.search).get('onboarding') === '1',
  )
  const [saving, setSaving] = useState(false)
  const markCourseDone = useCallback(() => setCourseDone(true), [])

  const load = () => {
    setSaveError(null)
    workspaceQuery.retry()
    groupQuery.retry()
  }

  useEffect(() => {
    if (!workspaceQuery.data) return
    setPresentationOk(Boolean(workspaceQuery.data.progress?.presentation_ok))
    setRulesOk(Boolean(workspaceQuery.data.progress?.rules_ok))
    setCourseDone(Boolean(workspaceQuery.data.progress?.presentation_ok))
  }, [workspaceQuery.data])

  const onboard = getWgOnboarding(slug)
  const sharedRules = [...new Set(onboard.rules)]
  const course = getWgSelfPaced(slug)
  const declined = state.progress?.status === 'rejected'
  const unlocked =
    !declined && state.progress?.presentation_ok && state.progress?.rules_ok
  const introductionRead = course
    ? courseDone && presentationOk
    : presentationOk

  const saveOnboard = async () => {
    setSaving(true)
    try {
      await apiPost(`/member/workspace/${encodeURIComponent(slug)}/onboard`, {
        presentationOk,
        rulesOk,
      })
      load()
    } catch (e) {
      setSaveError(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="workspacePage">
      <GroupSpaceBar
        slug={slug}
        group={groupQuery.data}
        activeTab="workspace"
        unlocked={Boolean(unlocked)}
      >
        {groupQuery.data && (
          <PageHeader
            title={groupQuery.data.name}
            description={groupQuery.data.focusLine}
          />
        )}
      </GroupSpaceBar>
      <Async query={groupQuery} skeletons={2}>
        {(group) => {
          return (
            <>
              {state.loading && <Skeletons n={3} />}
              {state.error && (
                <ErrorCard message={state.error} onRetry={load} />
              )}

              {!state.loading && !state.error && declined && (
                <section className="card stackSm">
                  <h2>Your membership was declined</h2>
                  <p>
                    This group’s Contact Points declined your membership.
                    Message them on the group page if you think this is a
                    mistake.
                  </p>
                  <A className="btn btn-secondary" href={`/groups/${slug}`}>
                    Open the group page
                  </A>
                </section>
              )}

              {!state.loading && !state.error && !declined && !unlocked && (
                <section
                  className={course ? 'wgOnboard' : 'card workspaceOnboarding'}
                  style={course ? deckStyle(course.brand) : undefined}
                  aria-labelledby="workspace-onboarding-title"
                >
                  <header
                    className={
                      course ? 'wgOnboardHead' : 'workspaceOnboardingHeader'
                    }
                  >
                    {course ? null : (
                      <span className="iconTile" aria-hidden>
                        <Lock size={20} strokeWidth={1.75} />
                      </span>
                    )}
                    <div>
                      <p className={course ? 'wgOnboardKicker' : 'pageEyebrow'}>
                        {course ? 'Self-paced onboarding' : 'Two short steps'}
                      </p>
                      <h2 id="workspace-onboarding-title">
                        {course ? `Join ${group.name}` : 'Join this group'}
                      </h2>
                      <p className={course ? 'wgOnboardLead' : 'meta'}>
                        {course
                          ? 'Walk through the introduction, then accept the shared rules to open activities, channels, and Contact Point details.'
                          : 'Read the introduction and accept the shared rules to open activities, channels, and Contact Point details.'}
                      </p>
                    </div>
                  </header>

                  {course ? (
                    <>
                      <WgSelfPaced
                        course={course}
                        storageKey={`youngo-wg-course:${slug}`}
                        onReachEnd={markCourseDone}
                      />
                      <section
                        className="wgOnboardRules"
                        aria-labelledby="wg-rules-title"
                      >
                        <h3 id="wg-rules-title">Shared rules</h3>
                        <ul>
                          {sharedRules.map((rule) => (
                            <li key={rule}>{rule}</li>
                          ))}
                        </ul>
                        <label className="authCheck">
                          <input
                            type="checkbox"
                            checked={presentationOk}
                            disabled={!courseDone}
                            onChange={(event) =>
                              setPresentationOk(event.target.checked)
                            }
                          />
                          <span>
                            {courseDone
                              ? 'I have read the group introduction.'
                              : 'Finish the introduction to confirm you have read it.'}
                          </span>
                        </label>
                        <label className="authCheck">
                          <input
                            type="checkbox"
                            checked={rulesOk}
                            onChange={(event) =>
                              setRulesOk(event.target.checked)
                            }
                          />
                          <span>
                            I agree to follow these group rules and YOUNGO
                            policies.
                          </span>
                        </label>
                      </section>
                      <footer className="wgOnboardFoot">
                        <p>
                          {introductionRead && rulesOk
                            ? 'Ready to unlock.'
                            : courseDone
                              ? 'Confirm both checks to continue.'
                              : 'Read through to the last slide, then confirm both checks.'}
                        </p>
                        <Button
                          className="wgOnboardUnlock"
                          variant="primary"
                          disabled={!introductionRead || !rulesOk || saving}
                          onClick={saveOnboard}
                        >
                          {saving ? 'Saving…' : 'Unlock workspace'}
                        </Button>
                      </footer>
                    </>
                  ) : (
                    <>
                      <div className="workspaceOnboardingSteps">
                        <fieldset className="workspaceOnboardingStep">
                          <legend>
                            <span>1</span> Group introduction
                          </legend>
                          <div className="workspaceIntroduction">
                            {onboard.presentation.map((paragraph) => (
                              <p key={paragraph} className="meta mandatePara">
                                {paragraph}
                              </p>
                            ))}
                          </div>
                          <label className="authCheck workspaceAgreement">
                            <input
                              type="checkbox"
                              checked={presentationOk}
                              onChange={(event) =>
                                setPresentationOk(event.target.checked)
                              }
                            />
                            <span>I have read the group introduction.</span>
                          </label>
                        </fieldset>
                        <fieldset className="workspaceOnboardingStep">
                          <legend>
                            <span>2</span> Shared rules
                          </legend>
                          <ul className="authBullet meta">
                            {sharedRules.map((rule) => (
                              <li key={rule}>{rule}</li>
                            ))}
                          </ul>
                          <label className="authCheck workspaceAgreement">
                            <input
                              type="checkbox"
                              checked={rulesOk}
                              onChange={(event) =>
                                setRulesOk(event.target.checked)
                              }
                            />
                            <span>
                              I agree to follow these group rules and YOUNGO
                              policies.
                            </span>
                          </label>
                        </fieldset>
                      </div>
                      <footer className="workspaceOnboardingFooter">
                        <p className="metaMuted">
                          {introductionRead && rulesOk
                            ? 'Ready to unlock.'
                            : 'Complete both checks to continue.'}
                        </p>
                        <Button
                          variant="primary"
                          disabled={!introductionRead || !rulesOk || saving}
                          onClick={saveOnboard}
                        >
                          {saving ? 'Saving…' : 'Unlock workspace'}
                        </Button>
                      </footer>
                    </>
                  )}
                </section>
              )}

              {!state.loading && !state.error && unlocked && (
                <div className="workspaceUnlocked">
                  <div className="workspaceStatusCard">
                    <div className="rowGap">
                      <Unlock
                        size={18}
                        strokeWidth={1.75}
                        className="workspaceStatusIcon"
                        aria-hidden
                      />
                      <div>
                        <h3>Workspace unlocked</h3>
                        <p className="meta">
                          Status: {state.progress?.status || 'active'}
                        </p>
                      </div>
                    </div>
                    <CheckCircle2 size={20} strokeWidth={1.75} aria-hidden />
                  </div>
                  <div className="workspaceLayout">
                    <div className="workspaceMain">
                      <Section
                        label="Upcoming meetings"
                        action={
                          <A className="inlineLink" href="/calendar">
                            Calendar
                          </A>
                        }
                      >
                        {group.events?.length ? (
                          group.events.map((e) => (
                            <EventCard key={e.slug} event={e} />
                          ))
                        ) : (
                          <p className="meta">
                            No meetings scheduled. Contact points post the next
                            one here and in the calendar.
                          </p>
                        )}
                      </Section>
                      <Section label="WG activities">
                        {state.activities?.length ? (
                          <div className="cardGrid">
                            {state.activities.map((activity) => (
                              <WgActivityCard
                                key={activity.id}
                                activity={activity}
                              />
                            ))}
                          </div>
                        ) : (
                          <p className="meta">
                            No activities yet. Contact points add calls and
                            tasks here.
                          </p>
                        )}
                      </Section>
                      {slug === 'energy' ? <EnergyMemberSteps /> : null}
                      <CollectiveBriefing slug={slug} />
                      <GroupTasks slug={slug} />
                      {group.submissions?.length > 0 && (
                        <Section label="Open submissions">
                          {group.submissions.map((sub) => (
                            <SubmissionCard key={sub.slug} sub={sub} />
                          ))}
                        </Section>
                      )}
                    </div>
                    <aside className="workspaceSide">
                      {(group.whatsappUrl || group.contact) && (
                        <>
                          {' '}
                          <Section label="Channels & contacts">
                            <div className="workspaceContactGrid">
                              {group.whatsappUrl && (
                                <a
                                  className="card cardTight workspaceChannelCard"
                                  href={group.whatsappUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <DestinationIcon
                                    url={group.whatsappUrl}
                                    size={20}
                                  />
                                  <strong>WhatsApp</strong>
                                  <ArrowUpRight
                                    size={17}
                                    strokeWidth={1.75}
                                    aria-hidden
                                  />
                                </a>
                              )}
                              {group.contact && (
                                <ContactCard contact={group.contact} />
                              )}
                            </div>
                          </Section>
                        </>
                      )}
                      {!group.workspaceResourcesLocked &&
                        group.resources?.length > 0 && (
                          <Section label="Shared resources">
                            <GroupResourceGroups
                              slug={slug}
                              resources={group.resources}
                              locked={false}
                            />
                          </Section>
                        )}
                    </aside>
                  </div>{' '}
                  <section
                    className="card workspaceReplay"
                    aria-labelledby="workspace-replay-title"
                  >
                    <div className="workspaceReplayHeader">
                      <span className="iconTile" aria-hidden>
                        <Play size={22} />
                      </span>
                      <div>
                        <h2 id="workspace-replay-title">Group introduction</h2>
                        <p className="meta">
                          {course
                            ? 'Revisit the self-paced slides and shared rules.'
                            : 'Revisit the group introduction and shared rules.'}
                        </p>
                      </div>
                      <Button
                        aria-expanded={reviewing}
                        aria-controls="workspace-onboarding-replay"
                        onClick={() => setReviewing((open) => !open)}
                      >
                        <Play size={17} aria-hidden />
                        {reviewing ? 'Hide onboarding' : 'Rewatch onboarding'}
                      </Button>
                    </div>
                    {reviewing && (
                      <div
                        id="workspace-onboarding-replay"
                        className="workspaceReplayBody"
                      >
                        {course ? (
                          <section
                            className="wgOnboard"
                            style={deckStyle(course.brand)}
                          >
                            <WgSelfPaced
                              course={course}
                              storageKey={`youngo-wg-course-review:${slug}`}
                              onReachEnd={markCourseDone}
                              startAtBeginning
                            />
                          </section>
                        ) : (
                          <div className="workspaceIntroduction">
                            {onboard.presentation.map((paragraph) => (
                              <p key={paragraph} className="meta mandatePara">
                                {paragraph}
                              </p>
                            ))}
                          </div>
                        )}
                        <h3>Shared rules</h3>
                        <ul className="authBullet meta">
                          {sharedRules.map((rule) => (
                            <li key={rule}>{rule}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                </div>
              )}
            </>
          )
        }}
      </Async>
    </div>
  )
}
