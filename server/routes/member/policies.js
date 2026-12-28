// YOUNGO Policies & Guidelines library. Signed-in members only: the
// catalogue lives on the server and is never sent to anonymous visitors.
import { Router } from 'express'
import { policyLibraryPayload } from '../../lib/policyLibrary.js'
import { requireAccount } from './guards.js'

export const router = Router()

router.get('/policies', async (req, res, next) => {
  try {
    if (!(await requireAccount(req, res))) return
    const group =
      typeof req.query.group === 'string' && req.query.group
        ? req.query.group.slice(0, 80)
        : undefined
    res.json(policyLibraryPayload(group !== undefined ? { group } : {}))
  } catch (error) {
    next(error)
  }
})
