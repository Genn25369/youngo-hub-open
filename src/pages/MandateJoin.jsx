import { useEffect, useState } from 'react'
import { TbChecklist as Checklist } from 'react-icons/tb'
import {
  cohortBySlug,
  MANDATE_COHORTS,
  MANDATE_JOIN_STORAGE_KEY,
  mandateJoinPath,
} from '../../shared/mandateJoin.js'
import { A, Button, PageHeader } from '../components/ui.jsx'
import { apiGet, apiPatch, apiPost } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import { navigate } from '../lib/router.js'

export function rememberCohort(slug) {
  try {
    sessionStorage.setItem(MANDATE_JOIN_STORAGE_KEY, slug)
  } catch {
    // A private window can refuse storage. The query string still carries the cohort.
  }
}

export function rememberedCohort() {
  try {
    return sessionStorage.getItem(MANDATE_JOIN_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

function forgetCohort() {
  try {
    sessionStorage.removeItem(MANDATE_JOIN_STORAGE_KEY)
  } catch {
    // Ignore storage failures. The account row is the record that matters.
  }
}

function TaskList({ tasks, verified }) {
  return (
    <ol className="stack">
      {tasks.map((task) => (
        <li key={task.id} className="card cardTight stack">
          <strong>{task.title}</strong>
          <p className="meta">{task.detail}</p>
          {task.href && task.afterCourse && !verified ? (
            <p className="meta">
              This opens after you finish the membership course: {task.href}
            </p>
          ) : null}
          {task.href && (!task.afterCourse || verified) ? (
            <A href={task.href}>{task.hrefLabel || task.href}</A>
          ) : null}
        </li>
      ))}
    </ol>
  )
}

export function MandateJoinLanding({ slug, account = null }) {
  const cohort = cohortBySlug(slug)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function openTasks() {
    if (!cohort) return
    setBusy(true)
    setError('')
    rememberCohort(cohort.slug)
    try {
      await apiPost('/member/mandate-join', { cohort: cohort.slug })
      forgetCohort()
      navigate('/mandate')
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  if (!cohort) {
    return (
      <main className="mandateGate">
        <div className="mandateShell stack">
          <h1>That signup link is not active</h1>
          <p className="meta">Use one of these role-holder links:</p>
          <ul className="stack">
            {MANDATE_COHORTS.map((item) => (
              <li key={item.slug}>
                <A href={mandateJoinPath(item.slug)}>{item.label}</A>
              </li>
            ))}
          </ul>
        </div>
      </main>
    )
  }

  return (
    <main className="mandateGate">
      <div className="mandateShell stack">
        <p className="meta">Sign up for your YOUNGO role</p>
        <h1>{cohort.label}</h1>
        <p>{cohort.intro}</p>
        <p className="meta">
          This link does not confirm your role yet. It starts a short checklist:
          first a note with links, then, after the membership course, your
          profile and a form where you tell us about your role.
        </p>
        <TaskList
          tasks={cohort.tasks}
          verified={Boolean(account?.isVerified)}
        />
        {error && <p className="meta">{error}</p>}
        {account ? (
          <Button variant="primary" disabled={busy} onClick={openTasks}>
            Start these steps
          </Button>
        ) : (
          <div className="stack">
            <A
              className="btn btn-primary"
              href={`/join?mandate=${cohort.slug}`}
              onClick={() => rememberCohort(cohort.slug)}
            >
              Create an account with this link
            </A>
            <A
              href={`/signin?mandate=${cohort.slug}`}
              onClick={() => rememberCohort(cohort.slug)}
            >
              I already have a Hub account
            </A>
          </div>
        )}
      </div>
    </main>
  )
}

function TaskEditor({ cohort, task, verified, onSaved }) {
  const [note, setNote] = useState(task.note || '')
  const [done, setDone] = useState(Boolean(task.done))
  const [links, setLinks] = useState(task.links || [])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    setError('')
    try {
      const result = await apiPatch(
        `/member/mandate-join/${cohort}/${task.id}`,
        { note, done },
      )
      setLinks(result.task?.links || [])
      onSaved(result.task)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="card cardTight stack">
      <strong>{task.title}</strong>
      <p className="meta">{task.detail}</p>
      {task.href && task.afterCourse && !verified ? (
        <p className="meta">
          This opens after you finish the membership course: {task.href}
        </p>
      ) : null}
      {task.href && (!task.afterCourse || verified) ? (
        <A href={task.href}>{task.hrefLabel || task.href}</A>
      ) : null}
      {task.noteLabel ? (
        <label className="field">
          <span>{task.noteLabel}</span>
          <textarea
            className="input textarea"
            rows="5"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
      ) : null}
      {links.length > 0 && (
        <ul className="stack">
          {links.map((link) => (
            <li key={link}>
              <a href={link} target="_blank" rel="noreferrer">
                {link}
              </a>
            </li>
          ))}
        </ul>
      )}
      <label className="field">
        <span>
          <input
            type="checkbox"
            checked={done}
            onChange={(event) => setDone(event.target.checked)}
          />{' '}
          Done
        </span>
      </label>
      {error && <p className="meta">{error}</p>}
      <Button variant="primary" disabled={busy} onClick={save}>
        Save
      </Button>
    </article>
  )
}

export function MandateTasks() {
  const { account } = useAccount()
  const [cohorts, setCohorts] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    const pending = rememberedCohort()
    ;(async () => {
      try {
        if (pending && cohortBySlug(pending)) {
          await apiPost('/member/mandate-join', { cohort: pending })
          forgetCohort()
        }
        const data = await apiGet('/member/mandate-join')
        if (alive) setCohorts(data.cohorts || [])
      } catch (err) {
        if (alive) setError(err.message)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  function replaceTask(slug, task) {
    setCohorts((current) =>
      (current || []).map((cohort) =>
        cohort.slug === slug
          ? {
              ...cohort,
              tasks: cohort.tasks.map((item) =>
                item.id === task.id ? { ...item, ...task } : item,
              ),
            }
          : cohort,
      ),
    )
  }

  return (
    <div className="stack">
      <PageHeader
        icon={Checklist}
        title="Your role checklist"
        description="Each signup link keeps its own notes. Saving a note does not confirm your role."
      />
      {error && <p className="meta">{error}</p>}
      {cohorts && cohorts.length === 0 && (
        <div className="card cardTight stack">
          <p>This account does not have a role checklist yet.</p>
          <ul className="stack">
            {MANDATE_COHORTS.map((item) => (
              <li key={item.slug}>
                <A href={mandateJoinPath(item.slug)}>{item.label}</A>
              </li>
            ))}
          </ul>
        </div>
      )}
      {(cohorts || []).map((cohort) => (
        <section key={cohort.slug} className="stack">
          <h2>{cohort.label}</h2>
          <p className="meta">{cohort.intro}</p>
          {cohort.tasks.map((task) => (
            <TaskEditor
              key={task.id}
              cohort={cohort.slug}
              task={task}
              verified={Boolean(account?.isVerified)}
              onSaved={(next) => replaceTask(cohort.slug, next)}
            />
          ))}
        </section>
      ))}
    </div>
  )
}
