import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { recordAudit } from '../../lib/audit.js'
import { appOrigin } from '../../lib/config.js'
import { emailConfigured } from '../../lib/notifications/transport.js'
import { renderEmailTemplate } from '../../lib/notifications/templates.js'
import {
  archiveNotification,
  countUnreadNotifications,
  listInboxNotifications,
  markNotificationsRead,
  markNotificationsUnread,
  unarchiveNotification,
} from '../../lib/notifications/inbox.js'
import { sendVerificationEmail } from '../../lib/verificationMail.js'
import {
  enqueueNotification,
  getNotificationPreferences,
  listEligibleNotificationAccountIds,
  listQueuedNotifications,
  updateNotificationPreferences,
} from '../../lib/notifications/store.js'
import { createRateLimiter } from '../../lib/rateLimit.js'
import { getAccessProfile } from '../../lib/access.js'
import {
  alertChoices,
  alertInput,
  sendScopedAlert,
} from '../../lib/notifications/alerts.js'
import { previewForAccount } from '../../lib/notifications/scheduler.js'
import { requireAccount, requireCapability, requireVerified } from './guards.js'

export const router = Router()

const verificationLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 4,
  key: (req) => String(req.account?.id || req.ip || 'unknown'),
})
const broadcastLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 4,
  key: (req) => String(req.account?.id || req.ip || 'unknown'),
})

function trustedActionUrl(value) {
  const text = String(value || '').trim()
  if (!text) return null
  const url = new URL(text, appOrigin())
  if (url.origin !== new URL(appOrigin()).origin)
    throw new Error('The action link must point to YOUNGO Hub.')
  return url.toString()
}

router.get('/notifications/digest-preview', async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store')
  try {
    const account = await requireAccount(req, res)
    if (!account || !requireVerified(req, res)) return
    res.json(await previewForAccount(account))
  } catch (error) {
    next(error)
  }
})

router.get('/notifications/preferences', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    res.json({
      ...(await getNotificationPreferences(account.id)),
      emailVerified: Boolean(account.emailVerifiedAt),
      canPreview: Boolean(account.isVerified),
      deliveryConfigured: emailConfigured(),
    })
  } catch (error) {
    next(error)
  }
})

router.get('/notifications', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    const [items, counts] = await Promise.all([
      listInboxNotifications(account.id, {
        category: String(req.query.category || ''),
        unreadOnly: req.query.unread === '1',
        limit: Number(req.query.limit) || 30,
        before: req.query.before ? String(req.query.before) : undefined,
      }),
      countUnreadNotifications(account.id),
    ])
    res.set('Cache-Control', 'no-store').json({ items, ...counts })
  } catch (error) {
    next(error)
  }
})

router.get('/notifications/unread-count', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    res
      .set('Cache-Control', 'no-store')
      .json(await countUnreadNotifications(account.id))
  } catch (error) {
    next(error)
  }
})

router.post('/notifications/read', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    const updated = await markNotificationsRead(account.id, {
      ids: req.body?.ids,
      all: req.body?.all === true,
      sourceType: req.body?.sourceType ? String(req.body.sourceType) : null,
      sourceId: req.body?.sourceId != null ? String(req.body.sourceId) : null,
    })
    res.json({
      ok: true,
      updated,
      ...(await countUnreadNotifications(account.id)),
    })
  } catch (error) {
    next(error)
  }
})

router.post('/notifications/:id/archive', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    const archived = await archiveNotification(account.id, req.params.id)
    if (!archived) {
      return res.status(404).json({
        error: { code: 'not_found', message: 'Notification not found.' },
      })
    }
    res.json({ ok: true, ...(await countUnreadNotifications(account.id)) })
  } catch (error) {
    next(error)
  }
})

router.post('/notifications/unread', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    const updated = await markNotificationsUnread(account.id, req.body?.ids)
    res.json({
      ok: true,
      updated,
      ...(await countUnreadNotifications(account.id)),
    })
  } catch (error) {
    next(error)
  }
})

router.post('/notifications/:id/unarchive', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    const restored = await unarchiveNotification(account.id, req.params.id, {
      restoreUnread: req.body?.restoreUnread === true,
    })
    if (!restored) {
      return res.status(404).json({
        error: { code: 'not_found', message: 'Notification not found.' },
      })
    }
    res.json({ ok: true, ...(await countUnreadNotifications(account.id)) })
  } catch (error) {
    next(error)
  }
})

router.patch('/notifications/preferences', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    if (
      !account.emailVerifiedAt &&
      Object.values(req.body?.email || {}).some(Boolean)
    ) {
      return res.status(409).json({
        error: {
          code: 'email_unverified',
          message: 'Verify your email address before enabling email updates.',
        },
      })
    }
    const before = await getNotificationPreferences(account.id)
    const preferences = await updateNotificationPreferences(
      account.id,
      req.body || {},
    )
    await recordAudit({
      actorId: account.id,
      action: 'notification.preferences_updated',
      targetType: 'notification_preference',
      targetId: account.id,
      before,
      after: preferences,
      requestId: req.requestId,
    })
    res.json({ preferences })
  } catch (error) {
    if (
      error.message?.startsWith('Invalid') ||
      error.message?.includes('must')
    ) {
      return res.status(400).json({
        error: { code: 'validation', message: error.message },
      })
    }
    next(error)
  }
})

router.post('/notifications/verify-email/request', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    req.account = account
    verificationLimit(req, res, async () => {
      try {
        if (account.emailVerifiedAt)
          return res.json({ ok: true, verified: true })
        if (!emailConfigured()) {
          return res.status(503).json({
            error: {
              code: 'email_not_configured',
              message: 'Email delivery is not configured for this Hub yet.',
            },
          })
        }
        await sendVerificationEmail(account)
        res.json({ ok: true, verified: false })
      } catch (error) {
        next(error)
      }
    })
  } catch (error) {
    next(error)
  }
})

router.get('/notifications/alert-access', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    const access = await getAccessProfile(account)
    res.json(alertChoices({ ...access, role: account.role }))
  } catch (error) {
    next(error)
  }
})

router.post('/notifications/alerts', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    req.account = account
    broadcastLimit(req, res, async () => {
      try {
        let input
        try {
          input = alertInput(req.body)
        } catch (error) {
          return res.status(400).json({
            error: { code: 'validation', message: error.message },
          })
        }
        const access = await getAccessProfile(account)
        const campaignId =
          String(req.get('x-idempotency-key') || '')
            .trim()
            .slice(0, 120) || randomUUID()
        const result = await sendScopedAlert({
          access: { ...access, role: account.role },
          input,
          scope: req.body?.scope,
          actorId: account.id,
          campaignId,
        })
        await recordAudit({
          actorId: account.id,
          action: 'notification.alert_sent',
          targetType: 'manual_alert',
          targetId: campaignId,
          after: {
            created: result.created,
            recipients: result.recipients,
            scope: result.scope,
          },
          reason: input.reason,
          requestId: req.requestId,
        })
        res.status(202).json({
          ok: true,
          campaignId,
          created: result.created,
          recipients: result.recipients,
        })
      } catch (error) {
        if (error.status) {
          return res.status(error.status).json({
            error: {
              code: error.code || 'forbidden',
              message: error.message,
            },
          })
        }
        next(error)
      }
    })
  } catch (error) {
    next(error)
  }
})

function broadcastInput(body) {
  const title = String(body?.title || '')
    .trim()
    .slice(0, 160)
  const message = String(body?.message || '')
    .trim()
    .slice(0, 4000)
  const reason = String(body?.reason || '')
    .trim()
    .slice(0, 500)
  if (!title || !message) throw new Error('A title and message are required.')
  if (reason.length < 8)
    throw new Error('Give a reason of at least 8 characters for this send.')
  const type = String(body?.scope?.type || '')
  if (!['all_active', 'working_group', 'team', 'account_ids'].includes(type))
    throw new Error('Choose a valid recipient scope.')
  const values = Array.isArray(body?.scope?.ids)
    ? body.scope.ids.map(String).filter(Boolean).slice(0, 200)
    : []
  if (type !== 'all_active' && !values.length)
    throw new Error('The selected scope is empty.')
  return {
    title,
    message,
    actionUrl: trustedActionUrl(body?.actionUrl),
    reason,
    scope: { type, ids: values },
  }
}

router.post('/admin/notifications/preview', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    req.account = account
    if (!(await requireCapability(req, res, 'notifications.send'))) return
    let input
    try {
      input = broadcastInput(req.body)
    } catch (error) {
      return res.status(400).json({
        error: { code: 'validation', message: error.message },
      })
    }
    res.json(
      await renderEmailTemplate('announcement', {
        title: input.title,
        message: input.message,
        actionUrl: input.actionUrl,
        actionLabel: 'Open YOUNGO Hub',
      }),
    )
  } catch (error) {
    next(error)
  }
})

router.post(
  '/admin/notifications/send',
  async (req, res, next) => {
    try {
      const account = await requireAccount(req, res)
      if (!account) return
      req.account = account
      if (!(await requireCapability(req, res, 'notifications.send'))) return
      next()
    } catch (error) {
      next(error)
    }
  },
  broadcastLimit,
  async (req, res, next) => {
    try {
      const account = req.account
      if (!emailConfigured()) {
        return res.status(503).json({
          error: {
            code: 'email_not_configured',
            message: 'Email delivery is not configured for this Hub yet.',
          },
        })
      }
      let input
      try {
        input = broadcastInput(req.body)
      } catch (error) {
        return res.status(400).json({
          error: { code: 'validation', message: error.message },
        })
      }
      const eligible = await listEligibleNotificationAccountIds({
        category: 'announcement',
        scope: input.scope,
      })
      const campaignId =
        String(req.get('x-idempotency-key') || '')
          .trim()
          .slice(0, 120) || randomUUID()
      let queued = 0
      for (const recipientId of eligible) {
        const result = await enqueueNotification({
          accountId: recipientId,
          category: 'announcement',
          templateKey: 'announcement',
          sourceType: 'admin_broadcast',
          sourceId: campaignId,
          deduplicationKey: `announcement:${campaignId}:${recipientId}`,
          payload: {
            title: input.title,
            message: input.message,
            actionUrl: input.actionUrl,
            actionLabel: 'Open YOUNGO Hub',
          },
        })
        if (result.created) queued += 1
      }
      await recordAudit({
        actorId: account.id,
        action: 'email.broadcast_queued',
        targetType: 'email_campaign',
        targetId: campaignId,
        after: {
          category: 'announcement',
          scope: input.scope,
          eligibleRecipients: eligible.length,
          queuedRecipients: queued,
        },
        reason: input.reason,
        requestId: req.requestId,
      })
      res.status(202).json({
        ok: true,
        campaignId,
        eligible: eligible.length,
        queued,
      })
    } catch (error) {
      next(error)
    }
  },
)

router.get('/admin/notifications/outbox', async (req, res, next) => {
  try {
    const account = await requireAccount(req, res)
    if (!account) return
    req.account = account
    if (!(await requireCapability(req, res, 'notifications.send'))) return
    res.json({ items: await listQueuedNotifications() })
  } catch (error) {
    next(error)
  }
})
