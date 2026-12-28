// Usage insights. The browser reports page opens; admins read the totals.
import { Router } from 'express'
import { requireAccount } from './guards.js'
import { createRateLimiter } from '../../lib/rateLimit.js'
import {
  isPage,
  logUsageError,
  recordView,
  usageEnabled,
  usageSummary,
} from '../../lib/usage.js'

export const router = Router()

const viewLimit = createRateLimiter({
  max: 600,
  key: (req) => req.account.id,
})

router.post(
  '/usage/view',
  async (req, res, next) => {
    if (await requireAccount(req, res)) next()
  },
  viewLimit,
  async (req, res) => {
    // The browser stops reporting for the rest of the visit when this is false.
    if (!usageEnabled()) return res.json({ enabled: false })
    if (!isPage(req.body?.page))
      return res.status(400).json({
        error: { code: 'validation', message: 'Unknown page.' },
      })
    // A failed count must never show the member an error.
    await recordView(req.account.id, req.body.page).catch(logUsageError)
    res.json({ enabled: true })
  },
)

router.get('/admin/usage', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (account.role !== 'admin')
    return res.status(403).json({
      error: { code: 'forbidden', message: 'Admin access required.' },
    })
  res.json(await usageSummary({ days: req.query.days }))
})
