import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { canManageWg } from '../../lib/access.js'
import { recordAudit } from '../../lib/audit.js'
import { appOrigin } from '../../lib/config.js'
import { createCoyNotice, listCoyNotices } from '../../lib/coyNotices.js'
import {
  addCoyParticipantsByEmail,
  isCoyAllowlisted,
  listCoyEmailAudienceIds,
  listCoyParticipantAccountIds,
  listCoyParticipants,
  removeCoyParticipant,
} from '../../lib/coyParticipants.js'
import { emailConfigured } from '../../lib/notifications/transport.js'
import { enqueueNotification } from '../../lib/notifications/store.js'
import { listSubscriptionsForAccounts } from '../../lib/pushStore.js'
import { createRateLimiter } from '../../lib/rateLimit.js'
import { requireAccount, requireVerified } from './guards.js'

export const router = Router()

const announceLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 12,
  key: (req) => String(req.account?.id || req.ip || 'unknown'),
})
const allowlistLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 30,
  key: (req) => String(req.account?.id || req.ip || 'unknown'),
})

async function requireCoyOrganizer(req, res) {
  const account = await requireAccount(req, res)
  if (!account) return null
  if (!requireVerified(req, res)) return null
  if (account.role !== 'admin' && !(await canManageWg(account, 'coy'))) {
    res.status(403).json({
      error: {
        code: 'forbidden',
        message: 'COY organizer access is required.',
      },
    })
    return null
  }
  req.account = account
  return account
}

function announceInput(body) {
  const title = String(body?.title || '')
    .trim()
    .slice(0, 160)
  const message = String(body?.message || '')
    .trim()
    .slice(0, 4000)
  const reason = String(body?.reason || '')
    .trim()
    .slice(0, 500)
  const channels = new Set(
    (Array.isArray(body?.channels) ? body.channels : ['hub', 'push', 'email'])
      .map(String)
      .filter((value) => ['hub', 'push', 'email'].includes(value)),
  )
  if (title.length < 4) throw new Error('Give the announcement a title.')
  if (message.length < 8) throw new Error('Write a short announcement body.')
  if (reason.length < 8)
    throw new Error('Give a reason of at least 8 characters for this send.')
  if (!channels.size) throw new Error('Choose at least one channel.')
  return { title, message, reason, channels: [...channels] }
}

router.get('/coy/notices', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    const organizer =
      account.role === 'admin' || (await canManageWg(account, 'coy'))
    if (!organizer && !(await isCoyAllowlisted(account.id))) {
      return res.json({ items: [], allowlisted: false })
    }
    res.json({
      items: await listCoyNotices({ limit: 20 }),
      allowlisted: true,
    })
  } catch (error) {
    next(error)
  }
})

router.get('/coy/participants', async (req, res, next) => {
  try {
    const account = await requireCoyOrganizer(req, res)
    if (!account) return
    const items = await listCoyParticipants()
    const participantIds = items.map((item) => item.accountId)
    const emailEligible = await listCoyEmailAudienceIds()
    const pushRows = await listSubscriptionsForAccounts(participantIds)
    res.json({
      items,
      summary: {
        participants: items.length,
        emailEligible: emailEligible.length,
        pushDevices: pushRows.length,
      },
    })
  } catch (error) {
    next(error)
  }
})

router.get('/coy/participants/summary', async (req, res, next) => {
  try {
    const account = await requireCoyOrganizer(req, res)
    if (!account) return
    const participantIds = await listCoyParticipantAccountIds()
    const emailEligible = await listCoyEmailAudienceIds()
    const pushRows = await listSubscriptionsForAccounts(participantIds)
    res.json({
      participants: participantIds.length,
      emailEligible: emailEligible.length,
      pushDevices: pushRows.length,
    })
  } catch (error) {
    next(error)
  }
})

router.post(
  '/coy/participants',
  async (req, res, next) => {
    try {
      if (await requireCoyOrganizer(req, res)) next()
    } catch (error) {
      next(error)
    }
  },
  allowlistLimit,
  async (req, res, next) => {
    try {
      const emails = req.body?.emails ?? req.body?.email ?? ''
      const result = await addCoyParticipantsByEmail({
        emails,
        addedBy: req.account.id,
        note: req.body?.note || null,
      })
      await recordAudit({
        actorId: req.account.id,
        action: 'coy.participants_added',
        targetType: 'coy_allowlist',
        targetId: 'coy',
        after: {
          requested: result.requested,
          added: result.added.length,
          already: result.already.length,
          missing: result.missing.length,
          inactive: result.inactive.length,
        },
        reason: 'COY organizer allowlist update',
        requestId: req.requestId,
      })
      res.status(201).json(result)
    } catch (error) {
      next(error)
    }
  },
)

router.delete('/coy/participants/:accountId', async (req, res, next) => {
  try {
    const account = await requireCoyOrganizer(req, res)
    if (!account) return
    const removed = await removeCoyParticipant(req.params.accountId)
    if (!removed) {
      return res.status(404).json({
        error: {
          code: 'not_found',
          message: 'That account is not on the COY allowlist.',
        },
      })
    }
    await recordAudit({
      actorId: account.id,
      action: 'coy.participant_removed',
      targetType: 'coy_allowlist',
      targetId: req.params.accountId,
      reason: 'COY organizer allowlist update',
      requestId: req.requestId,
    })
    res.json({ ok: true, removed: true })
  } catch (error) {
    next(error)
  }
})

router.post(
  '/coy/announce',
  async (req, res, next) => {
    try {
      if (await requireCoyOrganizer(req, res)) next()
    } catch (error) {
      next(error)
    }
  },
  announceLimit,
  async (req, res, next) => {
    try {
      let input
      try {
        input = announceInput(req.body)
      } catch (error) {
        return res.status(400).json({
          error: { code: 'validation', message: error.message },
        })
      }

      const participantIds = await listCoyParticipantAccountIds()
      if (!participantIds.length) {
        return res.status(400).json({
          error: {
            code: 'empty_allowlist',
            message:
              'Add COY participants to the allowlist before sending announcements.',
          },
        })
      }

      const campaignId =
        String(req.get('x-idempotency-key') || '')
          .trim()
          .slice(0, 120) || randomUUID()
      const result = {
        ok: true,
        campaignId,
        participants: participantIds.length,
        notice: null,
        email: { queued: 0, eligible: 0 },
        push: { sent: 0, failed: 0, pruned: 0, total: 0 },
      }

      if (input.channels.includes('hub')) {
        result.notice = await createCoyNotice({
          authorId: req.account.id,
          title: input.title,
          body: input.message,
          channels: input.channels,
        })
      }

      if (input.channels.includes('email')) {
        if (!emailConfigured()) {
          return res.status(503).json({
            error: {
              code: 'email_not_configured',
              message: 'Email delivery is not configured for this Hub yet.',
            },
          })
        }
        const audience = await listCoyEmailAudienceIds()
        result.email.eligible = audience.length
        for (const recipientId of audience) {
          const queued = await enqueueNotification({
            accountId: recipientId,
            category: 'group_mail',
            templateKey: 'group_mail',
            sourceType: 'coy_announce',
            sourceId: campaignId,
            deduplicationKey: `coy-announce:${campaignId}:${recipientId}`,
            payload: {
              title: input.title.startsWith('COY')
                ? input.title
                : `COY · ${input.title}`,
              message: input.message,
              actionUrl: `${appOrigin()}/groups/coy`,
              actionLabel: 'Open COY section',
            },
          })
          if (queued.created) result.email.queued += 1
        }
      }

      if (input.channels.includes('push')) {
        const { deliverPushPayload } = await import('../../lib/coyPush.js')
        result.push = await deliverPushPayload({
          accountIds: participantIds,
          title: input.title.startsWith('COY')
            ? input.title
            : `COY · ${input.title}`,
          body: input.message.slice(0, 180),
          url: '/groups/coy',
          tag: 'coy-announce',
        })
      }

      await recordAudit({
        actorId: req.account.id,
        action: 'coy.announce',
        targetType: 'coy_campaign',
        targetId: campaignId,
        after: {
          channels: input.channels,
          participants: participantIds.length,
          emailQueued: result.email.queued,
          pushSent: result.push.sent,
          noticeId: result.notice?.id || null,
        },
        reason: input.reason,
        requestId: req.requestId,
      })

      res.status(202).json(result)
    } catch (error) {
      if (error?.code === 'validation') {
        return res.status(400).json({
          error: { code: 'validation', message: error.message },
        })
      }
      next(error)
    }
  },
)
