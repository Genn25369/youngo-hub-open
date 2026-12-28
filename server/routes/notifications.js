import { timingSafeEqual } from 'node:crypto'
import express, { Router } from 'express'
import { findAccountByEmail } from '../lib/accounts.js'
import { recordAudit } from '../lib/audit.js'
import { consumeEmailVerificationToken } from '../lib/notifications/verification.js'
import {
  setEmailPreference,
  suppressAccountEmail,
} from '../lib/notifications/store.js'
import { readUnsubscribeToken } from '../lib/notifications/unsubscribe.js'
import { canonicalMailbox } from '../../shared/mailAddress.js'
import { getPool } from '../lib/db.js'
import {
  suppressExternalAddress,
  upsertDestination,
} from '../lib/mailExternal.js'
import {
  constituencyUnsubscribeState,
  keepMembershipAfterUnsubscribe,
  unsubscribeFromConstituency,
} from '../lib/constituencyUnsubscribe.js'

export const notificationRouter = Router()

notificationRouter.use(express.urlencoded({ extended: false, limit: '2kb' }))
notificationRouter.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

function resultPage(title, message) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:42rem;margin:4rem auto;padding:0 1rem;color:#14251d"><h1>${title}</h1><p>${message}</p><p><a href="/profile">Return to YOUNGO Hub</a></p></body></html>`
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function maskAddress(address) {
  const [local = '', domain = ''] = String(address || '').split('@')
  if (!domain) return 'this address'
  return `${local.slice(0, 1)}•••@${domain}`
}

const BUTTON =
  'display:inline-block;margin:.25rem .5rem .25rem 0;padding:.7rem 1.2rem;border-radius:999px;font:inherit;font-weight:700;cursor:pointer'
const PRIMARY = `${BUTTON};background:#087f5b;color:#fff;border:0`
const SECONDARY = `${BUTTON};background:#fff;color:#14251d;border:1px solid #9fb3a8`

function constituencyPage(title, paragraphs, forms = []) {
  const body = paragraphs.map((text) => `<p>${text}</p>`).join('')
  const buttons = forms
    .map(
      (form) =>
        `<form method="post" action="${escapeHtml(form.action)}" style="display:inline"><input type="hidden" name="action" value="${escapeHtml(form.value)}"><button type="submit" style="${form.primary ? PRIMARY : SECONDARY}">${escapeHtml(form.label)}</button></form>`,
    )
    .join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head><body style="font-family:system-ui,sans-serif;max-width:42rem;margin:4rem auto;padding:0 1rem;color:#14251d;line-height:1.5"><p style="font-weight:700;color:#087f5b;letter-spacing:.04em">YOUNGO</p><h1>${escapeHtml(title)}</h1>${body}${buttons ? `<div style="margin:1.5rem 0">${buttons}</div>` : ''}<p style="font-size:.9rem;color:#4d5b54">Questions? Write to <a href="mailto:contact@youngohub.org">contact@youngohub.org</a>.</p></body></html>`
}

// Our own page posts urlencoded forms with an action. Mail providers post
// List-Unsubscribe=One-Click, urlencoded or as multipart (not parsed here).
const ONE_CLICK = (req) =>
  String(req.body?.['List-Unsubscribe'] || '').trim() === 'One-Click' ||
  (/multipart\/form-data/i.test(String(req.get('content-type') || '')) &&
    !req.body?.action)

async function constituencyUnsubscribe(req, res, verified) {
  const action = req.method === 'POST' ? String(req.body?.action || '') : ''
  const self = `/api/notifications/unsubscribe?token=${encodeURIComponent(String(req.query.token))}`
  // RFC 8058: the mail app's own Unsubscribe button posts
  // List-Unsubscribe=One-Click. Act at once and answer without a page.
  if (req.method === 'POST' && ONE_CLICK(req)) {
    const done = await unsubscribeFromConstituency({
      destinationId: verified.destinationId,
      source: 'one_click_header',
      method: 'rfc8058_post',
      requestId: req.requestId,
    })
    return res
      .status(done.ok ? 200 : 400)
      .type('text/plain')
      .send(done.ok ? 'Unsubscribed.' : 'Link not valid.')
  }
  const state = await constituencyUnsubscribeState(verified.destinationId)
  if (!state)
    return res
      .status(400)
      .send(
        resultPage(
          'Link not valid',
          'This unsubscribe link is invalid. Write to contact@youngohub.org and we will remove you by hand.',
        ),
      )
  const who = escapeHtml(maskAddress(state.addressKey))

  if (action === 'keep') {
    const kept = await keepMembershipAfterUnsubscribe({
      destinationId: verified.destinationId,
      requestId: req.requestId,
    })
    return res.send(
      kept.ok
        ? constituencyPage('Your membership is back', [
            'Your YOUNGO membership and working groups have been restored, and you can sign in to the Hub again.',
            `You stay unsubscribed: we will not send constituency emails to ${who}.`,
          ])
        : constituencyPage('Nothing to restore', [
            'We could not find a membership to restore for this address, or the Membership Team has changed it since. Write to contact@youngohub.org and we will sort it out.',
          ]),
    )
  }

  if (action === 'unsubscribe' || action === 'unsubscribe_keep') {
    const keepMembership = action === 'unsubscribe_keep'
    const done = await unsubscribeFromConstituency({
      destinationId: verified.destinationId,
      source: 'unsubscribe_page',
      method: keepMembership ? 'page_keep_membership' : 'page_button',
      keepMembership,
      requestId: req.requestId,
    })
    if (!done.ok)
      return res
        .status(400)
        .send(resultPage('Link not valid', 'This unsubscribe link is invalid.'))
    const lines = [
      `You are unsubscribed. We will not send YOUNGO constituency emails to ${who} again.`,
    ]
    const forms = []
    if (done.action === 'removed') {
      lines.push(
        'Your YOUNGO membership has also ended, and your Hub account is closed. Nothing has been deleted.',
        'Only wanted fewer emails? Keep your membership and stay unsubscribed:',
      )
      forms.push({ action: self, value: 'keep', label: 'Keep my membership' })
    } else if (done.action === 'kept_at_request') {
      lines.push('Your YOUNGO membership and Hub account are unchanged.')
    } else if (done.action === 'held_role_holder') {
      lines.push(
        'You hold a YOUNGO role, so your membership and Hub account are unchanged. The Membership Team will check with you before anything else changes.',
      )
    }
    return res.send(constituencyPage('You are unsubscribed', lines, forms))
  }

  // GET (or a POST without an action): confirm first. Link scanners in mail
  // systems open links, so a plain visit never changes anything.
  if (state.suppressed && state.openRemoval)
    return res.send(
      constituencyPage(
        'You are already unsubscribed',
        [
          `We no longer send YOUNGO constituency emails to ${who}, and your YOUNGO membership ended when you unsubscribed.`,
          'Only wanted fewer emails? Keep your membership and stay unsubscribed:',
        ],
        [{ action: self, value: 'keep', label: 'Keep my membership' }],
      ),
    )
  if (
    state.suppressed &&
    (!state.hasAccount || state.membershipEnded || state.roleHolder)
  )
    return res.send(
      constituencyPage('You are already unsubscribed', [
        `We no longer send YOUNGO constituency emails to ${who}.`,
      ]),
    )
  if (state.hasAccount && !state.membershipEnded && !state.roleHolder)
    return res.send(
      constituencyPage(
        'Unsubscribe from YOUNGO emails',
        [
          `This stops every YOUNGO constituency email to ${who}.`,
          'This address belongs to a YOUNGO Hub account. Unsubscribing also ends your YOUNGO membership. If you only want fewer emails, choose the second button and you stay a member.',
        ],
        [
          {
            action: self,
            value: 'unsubscribe',
            label: 'Unsubscribe and leave YOUNGO',
            primary: true,
          },
          {
            action: self,
            value: 'unsubscribe_keep',
            label: 'Stop emails, keep my membership',
          },
        ],
      ),
    )
  return res.send(
    constituencyPage(
      'Unsubscribe from YOUNGO emails',
      [`This stops every YOUNGO constituency email to ${who}.`],
      [
        {
          action: self,
          value: 'unsubscribe',
          label: 'Unsubscribe',
          primary: true,
        },
      ],
    ),
  )
}

async function unsubscribe(req, res, next) {
  try {
    const verified = readUnsubscribeToken(req.query.token)
    if (verified?.v === 3)
      return await constituencyUnsubscribe(req, res, verified)
    if (!verified) {
      return res
        .status(400)
        .send(
          resultPage(
            'Link not valid',
            'This unsubscribe link is invalid. You can still change email settings from your Profile.',
          ),
        )
    }
    if (verified.v === 2) {
      const pool = getPool()
      const destination = pool
        ? (
            await pool.query(
              'SELECT address_key FROM mail_external_destinations WHERE id = $1',
              [verified.destinationId],
            )
          ).rows[0]
        : null
      if (destination?.address_key) {
        await suppressExternalAddress({
          addressKey: destination.address_key,
          scope: 'category',
          category: verified.category,
          reason: 'opt_out',
        })
      }
      await recordAudit({
        actorId: null,
        action: 'mail.external_category_opt_out',
        targetType: 'mail_external_destination',
        targetId: verified.destinationId,
        after: { category: verified.category },
        requestId: req.requestId,
      })
      return res.send(
        resultPage(
          'Email preference updated',
          'You will no longer receive this category at this address. Other categories were not changed.',
        ),
      )
    }
    await setEmailPreference(verified.accountId, verified.category, false)
    await recordAudit({
      actorId: verified.accountId,
      action: 'notification.preference_disabled',
      targetType: 'notification_preference',
      targetId: `${verified.accountId}:email:${verified.category}`,
      after: { channel: 'email', category: verified.category, enabled: false },
      requestId: req.requestId,
    })
    res.send(
      resultPage(
        'Email preference updated',
        `You will no longer receive ${verified.category} email. Other categories were not changed.`,
      ),
    )
  } catch (error) {
    next(error)
  }
}

notificationRouter.get('/unsubscribe', unsubscribe)
notificationRouter.post('/unsubscribe', unsubscribe)

notificationRouter.get('/verify-email', async (req, res, next) => {
  try {
    const result = await consumeEmailVerificationToken(req.query.token)
    if (!result) {
      return res
        .status(400)
        .send(
          resultPage(
            'Verification link not valid',
            'This verification link is invalid or expired. Request another from your Profile.',
          ),
        )
    }
    let mandate = null
    try {
      const { applyMandateFromRoster } = await import('../lib/applyMandate.js')
      mandate = await applyMandateFromRoster(result.accountId, {
        requestId: req.requestId,
      })
    } catch (error) {
      console.warn(
        JSON.stringify({
          event: 'mandate_self_verify_failed',
          accountId: result.accountId,
          message: error.message,
        }),
      )
    }
    await recordAudit({
      actorId: result.accountId,
      action: 'account.email_verified',
      targetType: 'account',
      targetId: result.accountId,
      after: {
        emailVerified: true,
        mandateApplied: Boolean(mandate?.applied),
      },
      requestId: req.requestId,
    })
    res.redirect(303, '/profile?emailVerified=1')
  } catch (error) {
    next(error)
  }
})

function webhookAuthorized(req) {
  const expected = String(process.env.EMAIL_WEBHOOK_SECRET || '')
  const supplied = String(req.get('x-email-webhook-secret') || '')
  if (!expected || !supplied) return false
  const left = Buffer.from(expected)
  const right = Buffer.from(supplied)
  return left.length === right.length && timingSafeEqual(left, right)
}

notificationRouter.post('/provider-events', async (req, res, next) => {
  try {
    if (!webhookAuthorized(req)) {
      return res
        .status(401)
        .json({ error: { code: 'unauthorized', message: 'Invalid webhook.' } })
    }
    const event = String(req.body?.event || '')
    if (!['hard_bounce', 'complaint'].includes(event)) {
      return res.status(202).json({ ok: true, ignored: true })
    }
    const providerEventId = String(req.body?.providerEventId || '').slice(
      0,
      255,
    )
    const pool = getPool()
    if (providerEventId && pool) {
      const seen = await pool.query(
        `SELECT 1 FROM email_suppressions WHERE provider_event_id = $1
         UNION ALL
         SELECT 1 FROM mail_external_suppressions WHERE provider_event_id = $1
         LIMIT 1`,
        [providerEventId],
      )
      if (seen.rowCount) return res.status(202).json({ ok: true })
    }
    const account = await findAccountByEmail(req.body?.email)
    if (account) {
      await suppressAccountEmail({
        accountId: account.id,
        email: account.email,
        reason: event,
        providerEventId: providerEventId || null,
      })
      await recordAudit({
        actorId: null,
        action: 'email.address_suppressed',
        targetType: 'account',
        targetId: account.id,
        after: { reason: event },
        requestId: req.requestId,
      })
    }
    const address = canonicalMailbox(req.body?.email)
    if (address && providerEventId && pool) {
      if (pool) {
        const client = await pool.connect()
        try {
          await client.query('BEGIN')
          await upsertDestination(client, address)
          await suppressExternalAddress({
            addressKey: address,
            scope: 'global',
            reason: event,
            providerEventId,
            client,
          })
          await client.query('COMMIT')
        } catch (error) {
          await client.query('ROLLBACK')
          throw error
        } finally {
          client.release()
        }
      }
    }
    res.status(202).json({ ok: true })
  } catch (error) {
    next(error)
  }
})
