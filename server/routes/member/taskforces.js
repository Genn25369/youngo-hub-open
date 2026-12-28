// Taskforce joins: members record "joined via Hub"; admins see who joined.
import { Router } from 'express'
import { requireAccount, requireVerified } from './guards.js'
import {
  TaskforceError,
  adminTaskforceCsv,
  adminTaskforceMembers,
  adminTaskforceOverview,
  joinTaskforce,
  leaveTaskforce,
  myTaskforces,
  taskforcesForCards,
} from '../../lib/taskforces.js'

export const router = Router()

function sendError(res, error) {
  if (error instanceof TaskforceError) {
    res
      .status(error.status)
      .json({ error: { code: error.code, message: error.message } })
    return true
  }
  return false
}

async function requireAdmin(req, res) {
  const account = await requireAccount(req, res)
  if (!account) return null
  // No Reforms Coordination Team role exists on the Hub, so names are admins only.
  if (account.role !== 'admin') {
    res.status(403).json({
      error: {
        code: 'forbidden',
        message: 'Taskforce join lists are available to admins only.',
      },
    })
    return null
  }
  return account
}

// Card data with public counts; a signed-in member also gets their own state.
router.get('/taskforces/cards', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  res.json({ cards: await taskforcesForCards(account.id) })
})

router.get('/taskforces/mine', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  res.json({ items: await myTaskforces(account.id) })
})

router.post('/taskforces/:key/join', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!requireVerified(req, res)) return
  try {
    res.json(
      await joinTaskforce(account.id, req.params.key, {
        source: req.body?.source === 'hub_confirm' ? 'hub_confirm' : 'hub_join',
      }),
    )
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.post('/taskforces/:key/leave', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!requireVerified(req, res)) return
  try {
    res.json(await leaveTaskforce(account.id, req.params.key))
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.get('/admin/taskforces', async (req, res) => {
  if (!(await requireAdmin(req, res))) return
  res.json({ campaigns: await adminTaskforceOverview() })
})

router.get('/admin/taskforces/members', async (req, res) => {
  if (!(await requireAdmin(req, res))) return
  try {
    const items = await adminTaskforceMembers({
      taskforce: req.query.taskforce || null,
      campaign: req.query.campaign || null,
      includeLeft: req.query.includeLeft !== '0',
    })
    res.json({ items })
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.get('/admin/taskforces/export.csv', async (req, res) => {
  if (!(await requireAdmin(req, res))) return
  try {
    const file = await adminTaskforceCsv({
      taskforce: req.query.taskforce || null,
      campaign: req.query.campaign || null,
      includeLeft: req.query.includeLeft !== '0',
    })
    res.set('Content-Type', 'text/csv; charset=utf-8')
    res.set('Content-Disposition', `attachment; filename="${file.filename}"`)
    res.send(file.body)
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})
