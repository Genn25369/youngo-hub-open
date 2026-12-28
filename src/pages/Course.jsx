import { useEffect, useRef, useState } from 'react'
import { apiPost, useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import {
  isMembershipCourse,
  isMembershipCourseResult,
} from '../lib/membershipCourse.js'
import {
  A,
  Button,
  Skeletons,
  ErrorCard,
  PageHeader,
} from '../components/ui.jsx'
import { navigate } from '../lib/router.js'
import {
  TbArrowLeft as ArrowLeft,
  TbCheck as Check,
  TbChevronLeft as ChevronLeft,
  TbChevronRight as ChevronRight,
} from 'react-icons/tb'

const INITIAL_PROGRESS = {
  accountId: null,
  courseKey: null,
  step: 'modules',
  moduleIdx: 0,
  answers: {},
  result: null,
  notice: '',
}

export function Course() {
  const { account, setAccount } = useAccount()
  const query = useApi('/member/course', [account?.id])
  const readError =
    query.error ||
    (!query.loading && !isMembershipCourse(query.data)
      ? 'Could not load complete course content. Please retry.'
      : null)
  const data = !query.loading && !readError ? query.data : null
  const courseKey = data
    ? JSON.stringify([
        data.revision,
        data.version,
        data.passScore,
        data.modules,
        data.quiz,
      ])
    : null
  const [error, setError] = useState(null)
  const [progress, setProgress] = useState(INITIAL_PROGRESS)
  const { step, moduleIdx, answers, result, notice } =
    progress.courseKey === courseKey && progress.accountId === account?.id
      ? progress
      : INITIAL_PROGRESS
  const [submitting, setSubmitting] = useState(false)
  const heading = useRef(null)
  const mounted = useRef(false)
  const context = useRef(null)
  context.current = {
    accountId: account?.id,
    courseKey,
    available: Boolean(data),
  }
  const updateProgress = (field, value) =>
    setProgress((previous) => {
      const current =
        previous.courseKey === courseKey && previous.accountId === account?.id
          ? previous
          : INITIAL_PROGRESS
      return {
        ...current,
        accountId: account?.id,
        courseKey,
        [field]: typeof value === 'function' ? value(current[field]) : value,
      }
    })
  const setStep = (value) => updateProgress('step', value)
  const setModuleIdx = (value) => updateProgress('moduleIdx', value)
  const setAnswers = (value) => updateProgress('answers', value)

  const load = () => {
    setError(null)
    query.retry()
  }

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    if (!courseKey) return
    setProgress((previous) =>
      previous.courseKey === courseKey && previous.accountId === account?.id
        ? previous
        : {
            ...INITIAL_PROGRESS,
            accountId: account?.id,
            courseKey,
            notice:
              previous.courseKey && previous.accountId === account?.id
                ? 'Course content changed. Your previous answers have been cleared.'
                : '',
          },
    )
    setError(null)
  }, [courseKey, account?.id])
  useEffect(() => {
    if (courseKey) heading.current?.focus()
  }, [courseKey, step, moduleIdx])

  if (readError) return <ErrorCard message={readError} onRetry={load} />
  if (!data)
    return (
      <>
        <p role="status">Loading membership course…</p>
        <Skeletons n={4} />
      </>
    )

  const mod = data.modules[moduleIdx]
  const lastModule = moduleIdx >= data.modules.length - 1

  const submitQuiz = async (e) => {
    e.preventDefault()
    if (submitting || !context.current.available) return
    const submitted = { ...context.current, path: window.location.pathname }
    const current = () =>
      mounted.current &&
      window.location.pathname === submitted.path &&
      context.current.available &&
      context.current.accountId === submitted.accountId &&
      context.current.courseKey === submitted.courseKey
    setSubmitting(true)
    setError(null)
    try {
      const res = await apiPost('/member/course/submit', {
        answers,
        revision: data.revision,
        accountId: submitted.accountId,
      })
      if (!current()) return
      if (!isMembershipCourseResult(res, data, submitted.accountId)) {
        setError(
          'Could not confirm this course result. Refresh the course and try again.',
        )
        return
      }
      updateProgress('result', res)
      setAccount(res.account)
      setStep('done')
    } catch (err) {
      if (current()) {
        setError(err.message)
        if ([401, 403].includes(err.status) || err.code === 'course_changed')
          query.retry()
      }
    } finally {
      if (mounted.current) setSubmitting(false)
    }
  }

  if (step === 'done' && result?.passed) {
    return (
      <div className="card" style={{ maxWidth: 520, margin: '24px auto' }}>
        <div className="rowGap" style={{ marginBottom: 12 }}>
          <span className="iconTile">
            <Check size={22} strokeWidth={1.75} aria-hidden />
          </span>
          <div>
            <h1 ref={heading} tabIndex={-1}>
              You’re verified
            </h1>
            <p className="meta" style={{ marginTop: 4 }}>
              Score {result.score}/{result.total}. Your account can use the full
              hub.
            </p>
          </div>
        </div>
        <p className="meta mandatePara">
          Next, browse Working groups and complete the introduction for any
          group you want to join. Use Calendar for meetings and Submissions for
          current drafting processes.
        </p>
        <div className="detailActions">
          <Button variant="primary" glow onClick={() => navigate('/')}>
            Enter platform
          </Button>
          <A href="/groups" className="btn btn-secondary">
            Working groups
          </A>
          <A href="/onboarding" className="btn btn-ghost">
            Onboarding home
          </A>
        </div>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Membership course"
        description={`Version ${data.version} · Pass score: ${data.passScore}/${data.quiz.length}.${account?.isVerified ? ' You already passed — review anytime.' : ''}`}
      />
      <Button disabled={submitting} onClick={load}>
        Refresh course
      </Button>
      {notice && <p role="status">{notice}</p>}

      {step === 'modules' && mod && (
        <>
          <div className="card courseModuleCard">
            <div className="courseModuleHeader">
              <div>
                <p className="metaMuted">
                  Module {moduleIdx + 1} of {data.modules.length} · ~
                  {mod.minutes} min
                </p>
                <h2 ref={heading} tabIndex={-1}>
                  {mod.title}
                </h2>
              </div>
              <div
                className="courseModuleNavigation"
                aria-label="Course modules"
              >
                <button
                  type="button"
                  className="iconButton"
                  aria-label="Previous module"
                  disabled={submitting || moduleIdx === 0}
                  onClick={() => setModuleIdx((i) => i - 1)}
                >
                  <ChevronLeft size={20} strokeWidth={1.75} aria-hidden />
                </button>
                <button
                  type="button"
                  className="iconButton"
                  aria-label="Next module"
                  disabled={submitting || lastModule}
                  onClick={() => setModuleIdx((i) => i + 1)}
                >
                  <ChevronRight size={20} strokeWidth={1.75} aria-hidden />
                </button>
              </div>
            </div>
            <div className="stackSm courseModuleBody">
              {mod.body.map((p, i) => (
                <p key={i} className="meta mandatePara">
                  {p}
                </p>
              ))}
            </div>
          </div>
          {lastModule && (
            <div className="courseModuleAction">
              <Button variant="primary" glow onClick={() => setStep('quiz')}>
                Start the membership test
              </Button>
            </div>
          )}
        </>
      )}

      {step === 'quiz' && (
        <form className="stack" style={{ marginTop: 16 }} onSubmit={submitQuiz}>
          {data.quiz.map((q, qi) => (
            <div
              key={q.id}
              className="card"
              role="radiogroup"
              aria-labelledby={`course-question-${qi}`}
            >
              <h3
                id={`course-question-${qi}`}
                ref={qi === 0 ? heading : undefined}
                tabIndex={-1}
              >
                {qi + 1}. {q.prompt}
              </h3>
              <div className="stackSm" style={{ marginTop: 10 }}>
                {q.choices.map((c) => (
                  <label
                    key={c.id}
                    className={`authChoice ${answers[q.id] === c.id ? 'active' : ''}`}
                    style={{ display: 'block' }}
                  >
                    <input
                      type="radio"
                      name={q.id}
                      disabled={submitting}
                      checked={answers[q.id] === c.id}
                      onChange={() =>
                        setAnswers((a) => ({ ...a, [q.id]: c.id }))
                      }
                    />
                    <span className="meta">{c.text}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
          {error && (
            <p className="meta" style={{ color: 'var(--danger)' }} role="alert">
              {error}
            </p>
          )}
          <div className="courseQuizActions">
            <Button
              type="button"
              variant="secondary"
              disabled={submitting}
              onClick={() => setStep('modules')}
            >
              <ArrowLeft size={18} strokeWidth={2} aria-hidden />
              Back to modules
            </Button>
            <Button type="submit" variant="primary" glow disabled={submitting}>
              {submitting ? 'Checking…' : 'Submit and continue'}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
