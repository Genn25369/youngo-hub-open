// Members reach a working group's Contact Points through the Hub: see who
// they are, send a message or a request, and read the reply. Contact Points
// read and answer on their workspace. In-app only: nothing here sends email.
import { Router } from 'express'
import { requireAccount, requireVerified } from './guards.js'
import { recordAudit } from '../../lib/audit.js'
import { createRateLimiter } from '../../lib/rateLimit.js'
import { WORKING_GROUP_SLUGS } from '../../../shared/workingGroups.js'
import {
  validateContactReply,
  validateContactRequest,
} from '../../../shared/wgContactRequests.js'
import {
  createContactRequest,
  isWgContactPoint,
  listGroupContactRequests,
  listOwnContactRequests,
  listWgContactPoints,
  replyToContactRequest,
} from '../../lib/wgContactRequests.js'

export const router = Router()

// Network-level backstop; the per-account hourly limit lives in the database.
const sendLimit = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 30 })

function fail(res, status, code, message, extra = {}) {
  if (extra.retryAfter) res.set('Retry-After', String(extra.retryAfter))
  return res.status(status).json({
    error: {
      code,
      message,
      ...(extra.fields ? { fields: extra.fields } : {}),
    },
  })
}

function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res)
    } catch (error) {
      if (error.status && error.code)
        return fail(res, error.status, error.code, error.message, error)
      next(error)
    }
  }
}

async function verifiedMember(req, res) {
  const account = await requireAccount(req, res)
  if (!account || !requireVerified(req, res)) return null
  if (!WORKING_GROUP_SLUGS.has(req.params.wg)) {
    fail(res, 404, 'not_found', 'Unknown working group.')
    return null
  }
  return account
}

/** Readers of a group's messages: its own active Contact Points and Leads. */
async function groupContactPoint(req, res) {
  const account = await verifiedMember(req, res)
  if (!account) return null
  if (!(await isWgContactPoint(account.id, req.params.wg))) {
    fail(
      res,
      403,
      'forbidden',
      'Only this group’s Contact Points can read messages sent to them.',
    )
    return null
  }
  return account
}

router.get(
  '/wg/:wg/contact-points',
  handle(async (req, res) => {
    const account = await verifiedMember(req, res)
    if (!account) return
    const items = await listWgContactPoints(req.params.wg)
    const isContactPoint = items.some((item) => item.id === account.id)
    res.json({
      items,
      viewer: {
        isContactPoint,
        canMessage: !isContactPoint && items.length > 0,
      },
    })
  }),
)

router.get(
  '/wg/:wg/contact-requests/mine',
  handle(async (req, res) => {
    const account = await verifiedMember(req, res)
    if (!account) return
    res.json({
      items: await listOwnContactRequests({ account, slug: req.params.wg }),
    })
  }),
)

router.post(
  '/wg/:wg/contact-requests',
  sendLimit,
  handle(async (req, res) => {
    const account = await verifiedMember(req, res)
    if (!account) return
    const checked = validateContactRequest(req.body)
    if (checked.fields)
      return fail(res, 400, 'validation', 'Please check the form.', {
        fields: checked.fields,
      })
    const result = await createContactRequest({
      account,
      slug: req.params.wg,
      input: checked.value,
    })
    if (result.created)
      await recordAudit({
        actorId: account.id,
        action: 'wg_contact_request.created',
        targetType: 'wg_contact_request',
        targetId: result.item.id,
        after: {
          wgSlug: req.params.wg,
          kind: result.item.kind,
          notified: result.notified,
        },
        requestId: req.requestId,
      })
    res.status(result.created ? 201 : 200).json({
      item: result.item,
      duplicate: !result.created,
      notified: result.notified,
    })
  }),
)

router.get(
  '/cp/:wg/contact-requests',
  handle(async (req, res) => {
    const account = await groupContactPoint(req, res)
    if (!account) return
    res.json({ items: await listGroupContactRequests({ slug: req.params.wg }) })
  }),
)

router.post(
  '/cp/:wg/contact-requests/:id/reply',
  handle(async (req, res) => {
    const account = await groupContactPoint(req, res)
    if (!account) return
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id))
      return fail(res, 404, 'not_found', 'Message not found.')
    const checked = validateContactReply(req.body)
    if (checked.fields)
      return fail(res, 400, 'validation', 'Please check the reply.', {
        fields: checked.fields,
      })
    const result = await replyToContactRequest({
      account,
      slug: req.params.wg,
      id: req.params.id,
      input: checked.value,
    })
    await recordAudit({
      actorId: account.id,
      action: 'wg_contact_request.replied',
      targetType: 'wg_contact_request',
      targetId: result.item.id,
      before: result.before,
      after: {
        status: result.item.status,
        replied: Boolean(checked.value.body),
      },
      requestId: req.requestId,
    })
    res.json({ item: result.item })
  }),
)
