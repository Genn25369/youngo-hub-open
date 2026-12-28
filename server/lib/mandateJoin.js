import { getPool } from './db.js'
import {
  cleanMandateNote,
  cohortBySlug,
  linksInNote,
  MANDATE_COHORTS,
} from '../../shared/mandateJoin.js'

function fail(status, code, message) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function taskView(task, saved) {
  const note = cleanMandateNote(saved?.note)
  return {
    id: task.id,
    title: task.title,
    detail: task.detail,
    href: task.href || '',
    hrefLabel: task.hrefLabel || '',
    afterCourse: Boolean(task.afterCourse),
    noteLabel: task.noteLabel || '',
    note,
    done: Boolean(saved?.done),
    links: linksInNote(note),
  }
}

function cohortView(cohort, row) {
  const saved = row?.tasks && typeof row.tasks === 'object' ? row.tasks : {}
  return {
    slug: cohort.slug,
    label: cohort.label,
    intro: cohort.intro,
    tasks: cohort.tasks.map((task) => taskView(task, saved[task.id])),
  }
}

export function publicCohort(slug) {
  const cohort = cohortBySlug(slug)
  if (!cohort) return null
  return cohortView(cohort, null)
}

function registrationTasks(details) {
  const when = details?.when === 'later' ? 'later' : 'now'
  const tasks = { timing: { note: when, done: when === 'later' } }
  if (when !== 'now') return tasks
  for (const id of ['mandate', 'role', 'activities']) {
    const note = cleanMandateNote(details?.[id])
    if (note) tasks[id] = { note, done: true }
  }
  return tasks
}

export async function attachMandateCohort(db, accountId, raw, details) {
  const cohort = cohortBySlug(raw)
  if (!cohort || !accountId || !db) return null
  await db.query(
    `INSERT INTO mandate_join_entries (account_id, cohort, tasks)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (account_id, cohort)
     DO UPDATE SET tasks = mandate_join_entries.tasks || EXCLUDED.tasks,
                   updated_at = now()`,
    [accountId, cohort.slug, JSON.stringify(registrationTasks(details))],
  )
  return cohort.slug
}

export async function listMandateJoin(accountId) {
  const pool = getPool()
  if (!pool) return []
  const { rows } = await pool.query(
    `SELECT cohort, tasks
       FROM mandate_join_entries
      WHERE account_id = $1
      ORDER BY created_at`,
    [accountId],
  )
  return rows
    .map((row) => {
      const cohort = cohortBySlug(row.cohort)
      return cohort ? cohortView(cohort, row) : null
    })
    .filter(Boolean)
}

export async function saveMandateTask(accountId, rawCohort, rawTask, input) {
  const cohort = cohortBySlug(rawCohort)
  if (!cohort) throw fail(404, 'not_found', 'That signup link is not active.')
  const task = cohort.tasks.find((item) => item.id === String(rawTask || ''))
  if (!task) throw fail(404, 'not_found', 'That task is not on this checklist.')
  if (!task.noteLabel && input.note) {
    throw fail(400, 'validation', 'This task has no note.')
  }
  const pool = getPool()
  if (!pool)
    throw fail(503, 'unavailable', 'The checklist store is not available.')
  const saved = {
    note: task.noteLabel ? cleanMandateNote(input.note) : '',
    done: Boolean(input.done),
  }
  const { rowCount } = await pool.query(
    `UPDATE mandate_join_entries
        SET tasks = jsonb_set(COALESCE(tasks, '{}'::jsonb), ARRAY[$3], $4::jsonb, true),
            updated_at = now()
      WHERE account_id = $1 AND cohort = $2`,
    [accountId, cohort.slug, task.id, JSON.stringify(saved)],
  )
  if (!rowCount) {
    throw fail(
      404,
      'not_found',
      'Open the signup link again to start this checklist.',
    )
  }
  return taskView(task, saved)
}

export function knownCohortSlugs() {
  return MANDATE_COHORTS.map((item) => item.slug)
}
