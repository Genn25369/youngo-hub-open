import { Router } from 'express'
import { requireAccount } from './guards.js'
import {
  attachMandateCohort,
  listMandateJoin,
  saveMandateTask,
} from '../../lib/mandateJoin.js'
import { getPool } from '../../lib/db.js'

export const router = Router()

function send(res, error) {
  const status = error.status || 500
  if (status >= 500) console.error('mandate-join:', error.message)
  res.status(status).json({
    error: {
      code: error.code || 'server_error',
      message:
        status >= 500
          ? 'The checklist could not be saved. Try again.'
          : error.message,
    },
  })
}

router.get('/mandate-join', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  try {
    res.json({ cohorts: await listMandateJoin(account.id) })
  } catch (error) {
    send(res, error)
  }
})

router.post('/mandate-join', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  try {
    const slug = await attachMandateCohort(
      getPool(),
      account.id,
      req.body?.cohort,
    )
    if (!slug) {
      return res.status(400).json({
        error: {
          code: 'validation',
          message: 'Choose one of the role signup links.',
        },
      })
    }
    res.status(201).json({
      cohort: slug,
      cohorts: await listMandateJoin(account.id),
    })
  } catch (error) {
    send(res, error)
  }
})

router.patch('/mandate-join/:cohort/:taskId', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  try {
    const task = await saveMandateTask(
      account.id,
      req.params.cohort,
      req.params.taskId,
      req.body || {},
    )
    res.json({ task })
  } catch (error) {
    send(res, error)
  }
})
