import { Router } from 'express'
import { findAccountByEmail, findAccountById } from '../../lib/accounts.js'
import { canonicalMailbox } from '../../../shared/mailAddress.js'
import { getAccessProfile, hasCapability } from '../../lib/access.js'
import {
  discardMailDraft,
  listMailDrafts,
  mailDeliveryReport,
  previewMailDraft,
  queueMailDraft,
  renderMailPreview,
  reviewMailDraft,
  searchMailPeople,
  reachForAccount,
  saveMailDraft,
} from '../../lib/mailDrafts.js'
import { suppressAccountEmail } from '../../lib/notifications/store.js'
import {
  suppressExternalAddress,
  upsertDestination,
} from '../../lib/mailExternal.js'
import { getPool } from '../../lib/db.js'
import { createRateLimiter } from '../../lib/rateLimit.js'
import { requireAccount } from './guards.js'

export const router = Router()

const queueLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
})

function sendError(res, error) {
  const status =
    error.code === 'not_eligible' || error.code === 'scope_forbidden'
      ? 403
      : error.code === 'not_found'
        ? 404
        : error.code === 'validation' || error.code === 'not_editable'
          ? 400
          : error.code === 'stale_review' || error.code === 'external_disabled'
            ? 409
            : error.code === 'mail_unavailable'
              ? 503
              : error.status || 500
  res.status(status).json({
    error: {
      code: error.code || 'server_error',
      message: error.message || 'Something went wrong. Please try again.',
    },
  })
}

async function author(req, res) {
  const session = await requireAccount(req, res)
  if (!session) return null
  if (!session.isVerified && session.role !== 'admin') {
    res.status(403).json({
      error: {
        code: 'not_verified',
        message: 'Complete the membership course to use this feature.',
      },
    })
    return null
  }
  const account = (await findAccountById(session.id)) || session
  req.account = account
  return account
}

router.get('/mail/reach', async (req, res) => {
  try {
    const account = await author(req, res)
    if (!account) return
    res.json(await reachForAccount(account))
  } catch (error) {
    sendError(res, error)
  }
})

router.get('/mail/drafts', async (req, res) => {
  try {
    const account = await author(req, res)
    if (!account) return
    const reach = await reachForAccount(account)
    const drafts = reach.canDraft ? await listMailDrafts(account.id) : []
    res.json({ reach, drafts })
  } catch (error) {
    sendError(res, error)
  }
})

router.get('/mail/people', async (req, res) => {
  try {
    const account = await author(req, res)
    if (!account) return
    const people = await searchMailPeople(account, req.query?.q)
    res.json({ people })
  } catch (error) {
    sendError(res, error)
  }
})

router.post('/mail/render', async (req, res) => {
  try {
    const account = await author(req, res)
    if (!account) return
    const rendered = await renderMailPreview(account, req.body)
    res.json({ subject: rendered.subject, html: rendered.html })
  } catch (error) {
    sendError(res, error)
  }
})

router.post('/mail/preview', async (req, res) => {
  try {
    const account = await author(req, res)
    if (!account) return
    res.json(await previewMailDraft(account, req.body?.scope))
  } catch (error) {
    sendError(res, error)
  }
})

router.post('/mail/drafts', async (req, res) => {
  try {
    const account = await author(req, res)
    if (!account) return
    const draft = await saveMailDraft(account, {
      ...req.body,
      scope: req.body?.scope,
    })
    res.status(201).json(draft)
  } catch (error) {
    sendError(res, error)
  }
})

router.patch('/mail/drafts/:id', async (req, res) => {
  try {
    const account = await author(req, res)
    if (!account) return
    res.json(await saveMailDraft(account, req.body, req.params.id))
  } catch (error) {
    sendError(res, error)
  }
})

router.post('/mail/drafts/:id/review', async (req, res) => {
  try {
    const account = await author(req, res)
    if (!account) return
    res.json(await reviewMailDraft(account, req.params.id))
  } catch (error) {
    sendError(res, error)
  }
})

router.post('/mail/drafts/:id/queue', queueLimit, async (req, res) => {
  try {
    const account = await author(req, res)
    if (!account) return
    res
      .status(202)
      .json(await queueMailDraft(account, req.params.id, req.body?.reviewId))
  } catch (error) {
    sendError(res, error)
  }
})

router.get('/mail/drafts/:id/delivery', async (req, res) => {
  try {
    const account = await author(req, res)
    if (!account) return
    res.json(await mailDeliveryReport(account, req.params.id))
  } catch (error) {
    sendError(res, error)
  }
})

router.post('/mail/suppressions', async (req, res) => {
  try {
    const account = await author(req, res)
    if (!account) return
    const access = await getAccessProfile(account)
    if (!hasCapability(access, 'mail.external.send')) {
      res.status(403).json({
        error: {
          code: 'scope_forbidden',
          message: 'This account cannot change external suppression.',
        },
      })
      return
    }
    const address = canonicalMailbox(req.body?.address)
    if (!address) {
      res.status(400).json({
        error: {
          code: 'validation',
          message: 'Enter one mailbox address to suppress.',
        },
      })
      return
    }
    const pool = getPool()
    if (!pool) {
      res.status(503).json({
        error: {
          code: 'mail_unavailable',
          message: 'Mail drafts need the Hub database.',
        },
      })
      return
    }
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await upsertDestination(client, address)
      await suppressExternalAddress({
        addressKey: address,
        scope: 'global',
        reason: 'manual',
        createdBy: account.id,
        client,
      })
      const existing = await findAccountByEmail(address)
      if (existing) {
        await suppressAccountEmail({
          accountId: existing.id,
          email: existing.email,
          reason: 'manual',
        })
      }
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
    res.json({ ok: true })
  } catch (error) {
    sendError(res, error)
  }
})

router.post('/mail/drafts/:id/discard', async (req, res) => {
  try {
    const account = await author(req, res)
    if (!account) return
    res.json(await discardMailDraft(account, req.params.id))
  } catch (error) {
    sendError(res, error)
  }
})
