// Contact Point sessions: a CP publishes a session for a group they are
// assigned to, and so may a session publisher, who can change only their own
// sessions; staff review off-allowlist links and "notify everyone" asks.
import express, { Router } from 'express'
import {
  canManageWg,
  canPublishWgSessions,
  getAccessProfile,
  hasCapability,
} from '../../lib/access.js'
import { recordAudit } from '../../lib/audit.js'
import { getPool } from '../../lib/db.js'
import { savePoster } from '../../lib/media.js'
import {
  approveLink,
  cancelSession,
  createSession,
  declineLink,
  decideEveryone,
  getSessionRow,
  listGroupSessions,
  listStaffSessions,
  previewSession,
  takeDownSession,
  updateSession,
} from '../../lib/cpSessions.js'
import { groupName } from '../../lib/store.js'
import { POSTER_MAX_BYTES } from '../../../shared/cpSessions.js'
import { requireAccount, requireVerified } from './guards.js'

export const router = Router()

const POSTERS_PER_HOUR = 20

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
      if (error.code === 'validation' || error.code === 'conflict')
        return fail(
          res,
          error.code === 'conflict' ? 409 : 400,
          error.code,
          error.message,
        )
      next(error)
    }
  }
}

function requireStorage(res) {
  if (getPool()) return true
  fail(res, 503, 'storage_unavailable', 'Sessions need the Hub database.')
  return false
}

async function requireSessionPublisher(req, res) {
  const account = await requireAccount(req, res)
  if (!account) return null
  if (!requireVerified(req, res)) return null
  const wg = String(req.params.wg || '')
  if (!groupName(wg)) {
    fail(res, 404, 'not_found', 'Unknown working group.')
    return null
  }
  if (!(await canPublishWgSessions(account, wg))) {
    fail(
      res,
      403,
      'forbidden',
      'Only Contact Points and session publishers of this working group can post its sessions.',
    )
    return null
  }
  if (!requireStorage(res)) return null
  return account
}

async function requireStaff(req, res) {
  const account = await requireAccount(req, res)
  if (!account) return null
  const access = await getAccessProfile(account)
  if (account.role !== 'admin' && !hasCapability(access, 'content.publish')) {
    fail(res, 403, 'forbidden', 'Staff review access is required.')
    return null
  }
  if (!requireStorage(res)) return null
  return account
}

async function groupSession(req, res, account) {
  const row = await getSessionRow(req.params.id)
  if (!row || row.wg_slug !== req.params.wg) {
    fail(res, 404, 'not_found', 'Session not found.')
    return null
  }
  if (
    String(row.created_by) !== String(account.id) &&
    !(await canManageWg(account, req.params.wg))
  ) {
    fail(res, 403, 'forbidden', 'You can change only the sessions you posted.')
    return null
  }
  return row
}

function reasonFrom(req, { required = false } = {}) {
  const reason = String(req.body?.reason || req.body?.note || '')
    .trim()
    .slice(0, 500)
  if (required && reason.length < 3) return null
  return reason
}

router.get(
  '/cp/:wg/sessions',
  handle(async (req, res) => {
    const account = await requireSessionPublisher(req, res)
    if (!account) return
    const manager = await canManageWg(account, req.params.wg)
    const items = await listGroupSessions(req.params.wg)
    res.json({
      group: { slug: req.params.wg, name: groupName(req.params.wg) },
      items: items.map((item) => ({
        ...item,
        canEdit: manager || String(item.createdBy) === String(account.id),
      })),
    })
  }),
)

router.post(
  '/cp/:wg/sessions/preview',
  handle(async (req, res) => {
    if (!(await requireSessionPublisher(req, res))) return
    res.json(await previewSession({ wg: req.params.wg, input: req.body || {} }))
  }),
)

router.post(
  '/cp/:wg/sessions',
  handle(async (req, res) => {
    const account = await requireSessionPublisher(req, res)
    if (!account) return
    const result = await createSession({
      actor: account,
      wg: req.params.wg,
      input: req.body || {},
      requestId: req.requestId,
    })
    res.status(201).json(result)
  }),
)

router.patch(
  '/cp/:wg/sessions/:id',
  handle(async (req, res) => {
    const account = await requireSessionPublisher(req, res)
    if (!account) return
    const row = await groupSession(req, res, account)
    if (!row) return
    res.json(
      await updateSession({
        actor: account,
        row,
        input: req.body || {},
        requestId: req.requestId,
      }),
    )
  }),
)

router.post(
  '/cp/:wg/sessions/:id/cancel',
  handle(async (req, res) => {
    const account = await requireSessionPublisher(req, res)
    if (!account) return
    const row = await groupSession(req, res, account)
    if (!row) return
    res.json(
      await cancelSession({
        actor: account,
        row,
        reason: reasonFrom(req),
        requestId: req.requestId,
      }),
    )
  }),
)

router.post(
  '/cp/:wg/posters',
  express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp'],
    limit: POSTER_MAX_BYTES,
  }),
  handle(async (req, res) => {
    const account = await requireSessionPublisher(req, res)
    if (!account) return
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM hub_media
        WHERE created_by=$1 AND created_at > now() - interval '1 hour'`,
      [account.id],
    )
    if (rows[0].n >= POSTERS_PER_HOUR)
      return fail(
        res,
        429,
        'rate_limited',
        'Too many uploads. Try again in an hour.',
      )
    const poster = await savePoster({
      bytes: Buffer.isBuffer(req.body) ? req.body : Buffer.from([]),
      contentType: req.get('content-type'),
      wgSlug: req.params.wg,
      actorId: account.id,
    })
    await recordAudit({
      actorId: account.id,
      action: 'media.poster_uploaded',
      targetType: 'hub_media',
      targetId: poster.id,
      after: {
        wg: req.params.wg,
        byteSize: poster.byteSize,
        width: poster.width,
        height: poster.height,
      },
      requestId: req.requestId,
    })
    res.status(201).json({ poster })
  }),
)

router.get(
  '/staff/sessions',
  handle(async (req, res) => {
    if (!(await requireStaff(req, res))) return
    res.json({ items: await listStaffSessions() })
  }),
)

async function staffSession(req, res) {
  const row = await getSessionRow(req.params.id)
  if (!row) {
    fail(res, 404, 'not_found', 'Session not found.')
    return null
  }
  return row
}

const staffActions = {
  'approve-link': (args) => approveLink({ ...args, note: args.reason }),
  'decline-link': (args) => declineLink(args),
  'approve-everyone': (args) =>
    decideEveryone({ ...args, approve: true, note: args.reason }),
  'decline-everyone': (args) =>
    decideEveryone({ ...args, approve: false, note: args.reason }),
  'take-down': (args) => takeDownSession(args),
}
const REASON_REQUIRED = new Set(['decline-link', 'take-down'])

router.post(
  '/staff/sessions/:id/:action',
  handle(async (req, res) => {
    const action = staffActions[req.params.action]
    if (!action) return fail(res, 404, 'not_found', 'Unknown action.')
    const account = await requireStaff(req, res)
    if (!account) return
    const row = await staffSession(req, res)
    if (!row) return
    const reason = reasonFrom(req, {
      required: REASON_REQUIRED.has(req.params.action),
    })
    if (reason === null)
      return fail(res, 400, 'validation', 'Add a short reason.', {
        reason: 'Add a short reason.',
      })
    const result = await action({
      actor: account,
      row,
      reason,
      requestId: req.requestId,
    })
    res.json(result)
  }),
)
