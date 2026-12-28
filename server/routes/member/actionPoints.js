// Personal action points for the signed-in member. Read-only.
import { Router } from 'express'
import { requireAccount } from './guards.js'
import { actionPointsFor } from '../../lib/actionPoints.js'

export const router = Router()

router.get('/action-points', async (req, res, next) => {
  const account = await requireAccount(req, res)
  if (!account) return
  try {
    res.json(await actionPointsFor(account))
  } catch (error) {
    next(error)
  }
})
