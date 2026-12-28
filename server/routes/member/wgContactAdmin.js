// Admin reading of working-group contact messages. Protected messages (a
// mandate holder is involved) need that mandate holder's permission. In-app
// only: nothing here sends email or push.
import { Router } from 'express'
import { requireAccount, requireVerified } from './guards.js'
import { recordAudit } from '../../lib/audit.js'
import {
  decideAccess,
  listAccessForMandateHolder,
  listMessagesForAdmin,
  readMessageAsAdmin,
  requestAccess,
  revokeAccess,
} from '../../lib/wgContactAdminAccess.js'

export const router = Router()

function fail(res, status, code, message, extra = {}) {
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

async function verified(req, res) {
  const account = await requireAccount(req, res)
  if (!account || !requireVerified(req, res)) return null
  return account
}

async function platformAdmin(req, res) {
  const account = await verified(req, res)
  if (!account) return null
  if (account.role !== 'admin') {
    fail(res, 403, 'forbidden', 'Platform admin access is required.')
    return null
  }
  return account
}

router.get(
  '/admin/wg-contact-messages',
  handle(async (req, res) => {
    const admin = await platformAdmin(req, res)
    if (!admin) return
    const { items, readIds, grantDays } = await listMessagesForAdmin({ admin })
    if (readIds.length)
      await recordAudit({
        actorId: admin.id,
        action: 'wg_contact_request.admin_listed',
        targetType: 'wg_contact_request',
        targetId: null,
        after: { messageIds: readIds, count: readIds.length },
        requestId: req.requestId,
      })
    res.json({ items, grantDays })
  }),
)

router.get(
  '/admin/wg-contact-messages/:id',
  handle(async (req, res) => {
    const admin = await platformAdmin(req, res)
    if (!admin) return
    const result = await readMessageAsAdmin({ admin, id: req.params.id })
    await recordAudit({
      actorId: admin.id,
      action: 'wg_contact_request.admin_read',
      targetType: 'wg_contact_request',
      targetId: result.item.id,
      after: {
        via: result.via,
        ...(result.accessRequestId
          ? { accessRequestId: result.accessRequestId }
          : {}),
      },
      requestId: req.requestId,
    })
    res.json({ item: result.item })
  }),
)

router.post(
  '/admin/wg-contact-messages/:id/access-requests',
  handle(async (req, res) => {
    const admin = await platformAdmin(req, res)
    if (!admin) return
    const result = await requestAccess({
      admin,
      id: req.params.id,
      reason: req.body?.reason,
    })
    await recordAudit({
      actorId: admin.id,
      action: 'wg_contact_access.requested',
      targetType: 'wg_contact_access_request',
      targetId: result.request.id,
      after: { messageId: result.messageId, approvers: result.approvers },
      reason: String(req.body?.reason || '')
        .trim()
        .slice(0, 500),
      requestId: req.requestId,
    })
    res.status(201).json({ request: result.request })
  }),
)

router.get(
  '/wg-contact-access-requests/mine',
  handle(async (req, res) => {
    const account = await verified(req, res)
    if (!account) return
    res.json({ items: await listAccessForMandateHolder({ account }) })
  }),
)

router.post(
  '/wg-contact-access-requests/:id/decision',
  handle(async (req, res) => {
    const account = await verified(req, res)
    if (!account) return
    const decision = String(req.body?.decision || '')
    const result = await decideAccess({ account, id: req.params.id, decision })
    await recordAudit({
      actorId: account.id,
      action:
        decision === 'grant'
          ? 'wg_contact_access.granted'
          : 'wg_contact_access.denied',
      targetType: 'wg_contact_access_request',
      targetId: result.request.id,
      before: { status: result.before },
      after: {
        status: result.request.status,
        messageId: result.messageId,
        grantExpiresAt: result.request.grant_expires_at,
      },
      requestId: req.requestId,
    })
    res.json({ ok: true, state: result.request.status })
  }),
)

router.post(
  '/wg-contact-access-requests/:id/revoke',
  handle(async (req, res) => {
    const account = await verified(req, res)
    if (!account) return
    const result = await revokeAccess({ account, id: req.params.id })
    await recordAudit({
      actorId: account.id,
      action: 'wg_contact_access.revoked',
      targetType: 'wg_contact_access_request',
      targetId: result.request.id,
      before: { status: result.before },
      after: { status: 'revoked', messageId: result.messageId },
      requestId: req.requestId,
    })
    res.json({ ok: true, state: 'revoked' })
  }),
)
