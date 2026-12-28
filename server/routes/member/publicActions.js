// Contact-point pilot for public "This week" actions. Contact Points of the
// pilot working group submit; a separate reviewer with content.review (or an
// admin) publishes. Public pages read only via GET /api/this-week.
import { Router } from 'express'
import {
  canManageWg,
  canPublishWgSessions,
  getAccessProfile,
  hasCapability,
} from '../../lib/access.js'
import { recordAudit } from '../../lib/audit.js'
import {
  closeAction,
  createAction,
  getActionRow,
  listGroupActions,
  listReviewQueue,
  pilotWorkingGroup,
  reviewAction,
  updateAction,
} from '../../lib/publicActions.js'
import { requireAccount, requireVerified } from './guards.js'

export const router = Router()

function fail(res, status, code, message, fields) {
  return res.status(status).json({
    error: { code, message, ...(fields ? { fields } : {}) },
  })
}

function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res)
    } catch (error) {
      if (error.status && error.code)
        return fail(res, error.status, error.code, error.message, error.fields)
      next(error)
    }
  }
}

async function isReviewer(account) {
  const access = await getAccessProfile(account)
  return account.role === 'admin' || hasCapability(access, 'content.review')
}

async function requirePilotContact(req, res) {
  const account = await requireAccount(req, res)
  if (!account || !requireVerified(req, res)) return null
  const pilot = pilotWorkingGroup()
  if (!pilot || req.params.wg !== pilot.slug) {
    fail(
      res,
      404,
      'not_in_pilot',
      'Public actions are piloted with one working group only.',
    )
    return null
  }
  if (!(await canPublishWgSessions(account, pilot.slug))) {
    fail(
      res,
      403,
      'forbidden',
      'Only Contact Points of the pilot working group can submit public actions.',
    )
    return null
  }
  return account
}

async function requireReviewer(req, res) {
  const account = await requireAccount(req, res)
  if (!account || !requireVerified(req, res)) return null
  if (!(await isReviewer(account))) {
    fail(res, 403, 'forbidden', 'Content review access is required.')
    return null
  }
  return account
}

router.get(
  '/public-actions/review',
  handle(async (req, res) => {
    if (!(await requireReviewer(req, res))) return
    res.set('Cache-Control', 'no-store')
    res.json({ items: await listReviewQueue(), pilot: pilotWorkingGroup() })
  }),
)

router.post(
  '/public-actions/review/:id',
  handle(async (req, res) => {
    const account = await requireReviewer(req, res)
    if (!account) return
    const row = await getActionRow(req.params.id)
    if (!row) return fail(res, 404, 'not_found', 'Action not found.')
    const item = await reviewAction({
      actor: account,
      row,
      decision: req.body?.decision,
      note: req.body?.note,
      expectedVersion: Number(req.body?.expectedVersion),
    })
    await recordAudit({
      actorId: account.id,
      action: `public_action.${item.status === 'open' ? 'published' : 'declined'}`,
      targetType: 'public_action',
      targetId: item.id,
      after: { status: item.status, visibility: item.visibility },
      requestId: req.requestId,
    })
    res.json({ item })
  }),
)

router.get(
  '/public-actions/:wg',
  handle(async (req, res) => {
    const account = await requireAccount(req, res)
    if (!account || !requireVerified(req, res)) return
    const pilot = pilotWorkingGroup()
    const reviewer = await isReviewer(account)
    const contact =
      pilot?.slug === req.params.wg &&
      (await canPublishWgSessions(account, req.params.wg))
    if (!reviewer && !contact)
      return fail(res, 403, 'forbidden', 'Not available for this group.')
    res.set('Cache-Control', 'no-store')
    res.json({
      items: await listGroupActions(req.params.wg),
      pilot,
      canSubmit: Boolean(contact),
      canReview: reviewer,
    })
  }),
)

router.post(
  '/public-actions/:wg',
  handle(async (req, res) => {
    const account = await requirePilotContact(req, res)
    if (!account) return
    const item = await createAction({
      actor: account,
      wg: req.params.wg,
      input: req.body || {},
    })
    await recordAudit({
      actorId: account.id,
      action: 'public_action.submitted',
      targetType: 'public_action',
      targetId: item.id,
      after: { status: item.status, visibility: item.visibility },
      requestId: req.requestId,
    })
    res.status(201).json({ item })
  }),
)

router.patch(
  '/public-actions/:wg/:id',
  handle(async (req, res) => {
    const account = await requirePilotContact(req, res)
    if (!account) return
    const row = await getActionRow(req.params.id)
    if (!row || row.wg_slug !== req.params.wg)
      return fail(res, 404, 'not_found', 'Action not found.')
    if (
      String(row.created_by) !== String(account.id) &&
      !(await canManageWg(account, req.params.wg))
    )
      return fail(
        res,
        403,
        'forbidden',
        'You can change only your own actions.',
      )
    const body = req.body || {}
    const item =
      body.close || body.withdraw
        ? await closeAction({ actor: account, row, withdraw: !!body.withdraw })
        : await updateAction({
            actor: account,
            row,
            input: body,
            expectedVersion: Number(body.expectedVersion),
          })
    await recordAudit({
      actorId: account.id,
      action: `public_action.${body.close ? 'closed' : body.withdraw ? 'withdrawn' : 'updated'}`,
      targetType: 'public_action',
      targetId: item.id,
      after: { status: item.status, visibility: item.visibility },
      requestId: req.requestId,
    })
    res.json({ item })
  }),
)
