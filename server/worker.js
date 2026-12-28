import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  emailConfigured,
  deliveryFailure,
  sendTemplatedEmail,
} from './lib/notifications/transport.js'
import { pushConfigured } from './lib/notifications/config.js'
import {
  requeueExpiredPushLeases,
  runPushBatch,
} from './lib/notifications/pushQueue.js'
import {
  claimDueNotifications,
  notificationClaimIsCurrent,
  deferNotification,
  countSentNotificationsSince,
  deliveryDecision,
  markNotificationFailed,
  markNotificationSent,
  markNotificationSuppressed,
  requeueExpiredLeases,
} from './lib/notifications/store.js'
import { scheduleDueNotifications } from './lib/notifications/scheduler.js'
import { runDueEventReminderJobs } from './lib/notifications/eventReminders.js'
import { unsubscribeUrl } from './lib/notifications/unsubscribe.js'
import { getPool } from './lib/db.js'
import { runNegotiationDigestIfDue } from './lib/negotiationDigest.js'
import { validateRuntimeConfig } from './lib/config.js'
import {
  claimDueExternal,
  countExternalSentSince,
  nextDeliveryQueue,
  processExternalMail,
  redactExpiredExternalAddresses,
  requeueExpiredExternalLeases,
} from './lib/mailExternal.js'

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function positiveNumber(value, fallback, { integer = false } = {}) {
  const parsed = Number(value ?? fallback)
  if (
    !Number.isFinite(parsed) ||
    parsed <= 0 ||
    (integer && !Number.isInteger(parsed))
  ) {
    return fallback
  }
  return parsed
}

function messageId(item, env) {
  const domain =
    String(env.EMAIL_MESSAGE_DOMAIN || '').trim() ||
    new URL(env.APP_ORIGIN || 'http://localhost:5173').hostname
  return `<notification-${item.id}@${domain}>`
}

/** Working-group session mail is sent as "YOUNGO Hub" <EMAIL_FROM>. */
export function senderFor(item, env = process.env) {
  const address = String(env.EMAIL_FROM || '').trim()
  if (item?.templateKey !== 'wg_session' || !address || address.includes('<'))
    return undefined
  return `"YOUNGO Hub" <${address}>`
}

export async function processNotification(item, env = process.env) {
  const decision = await deliveryDecision(item)
  if (!(await notificationClaimIsCurrent(item)))
    return { status: 'stale_claim' }
  if (!decision.allowed) {
    if (decision.retryAt) {
      if (!(await deferNotification(item, decision.retryAt, decision.reason)))
        return { status: 'stale_claim' }
      return { status: 'retry', reason: decision.reason }
    }
    if (!(await markNotificationSuppressed(item, decision.reason)))
      return { status: 'stale_claim' }
    return { status: 'suppressed', reason: decision.reason }
  }
  try {
    const result = await sendTemplatedEmail({
      to: decision.account.email,
      templateKey: item.templateKey,
      data: item.payload,
      unsubscribeUrl: unsubscribeUrl(item.accountId, item.category, env),
      messageId: messageId(item, env),
      from: senderFor(item, env),
      env,
    })
    if (!(await markNotificationSent(item, result.messageId)))
      return { status: 'stale_claim' }
    return { status: 'sent' }
  } catch (error) {
    const failure = deliveryFailure(error)
    if (!(await markNotificationFailed(item, failure)))
      return { status: 'stale_claim' }
    return {
      status: failure.permanent ? 'failed' : 'retry',
      code: failure.code,
    }
  }
}

async function deliverBatch(env) {
  const maxPerDay = positiveNumber(env.EMAIL_MAX_PER_DAY, 500, {
    integer: true,
  })
  const startOfDay = new Date()
  startOfDay.setUTCHours(0, 0, 0, 0)
  const sentToday =
    (await countSentNotificationsSince(startOfDay)) +
    (await countExternalSentSince(startOfDay))
  let remaining = Math.max(maxPerDay - sentToday, 0)
  if (!remaining) return { processed: 0, capped: true }
  const maxPerSecond = positiveNumber(env.EMAIL_MAX_PER_SECOND, 1)
  const interval = Math.ceil(1000 / maxPerSecond)
  const results = []
  for (let index = 0; index < Math.min(remaining, 25); index += 1) {
    if (index) await sleep(interval)
    const sentNow =
      (await countSentNotificationsSince(startOfDay)) +
      (await countExternalSentSince(startOfDay))
    remaining = Math.max(maxPerDay - sentNow, 0)
    if (!remaining) break
    // Member and external queues alternate so one cannot starve the other.
    // Claim only when ready to send; pacing must not consume queued leases.
    const preferred = nextDeliveryQueue(index)
    let kind
    let item
    const takeMember = async () => {
      const [claimed] = await claimDueNotifications({ limit: 1 })
      return claimed || null
    }
    const takeExternal = async () => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const claimed = await claimDueExternal({
          env,
          globalRemaining: remaining,
        })
        if (claimed.item) return claimed.item
        if (!claimed.deferred) return null
      }
      return null
    }
    if (preferred === 'external') {
      item = await takeExternal()
      kind = item ? 'external' : null
      if (!item) {
        item = await takeMember()
        kind = item ? 'member' : null
      }
    } else {
      item = await takeMember()
      kind = item ? 'member' : null
      if (!item) {
        item = await takeExternal()
        kind = item ? 'external' : null
      }
    }
    if (!item) break
    results.push(
      kind === 'external'
        ? await processExternalMail(item, env)
        : await processNotification(item, env),
    )
  }
  return { processed: results.length, results, capped: false }
}

export async function runNotificationBatch(env = process.env) {
  const pool = getPool()
  if (!pool) return deliverBatch(env)
  const client = await pool.connect()
  let locked = false
  try {
    locked = (
      await client.query(
        "SELECT pg_try_advisory_lock(hashtext('youngo-email-delivery')) AS locked",
      )
    ).rows[0].locked
    if (!locked) return { processed: 0, skipped: 'lock_busy' }
    return await deliverBatch(env)
  } finally {
    if (locked)
      await client.query(
        "SELECT pg_advisory_unlock(hashtext('youngo-email-delivery'))",
      )
    client.release()
  }
}

let digestInFlight = null

// The weekly negotiations digest runs beside the delivery loop, never inside
// it: it is not awaited, it cannot throw into the loop, and only one runs.
export function checkNegotiationDigest(env = process.env) {
  if (digestInFlight) return digestInFlight
  digestInFlight = runNegotiationDigestIfDue({ env })
    .then((result) => {
      if (
        !['disabled', 'not_due', 'running', 'backoff'].includes(result.status)
      )
        console.log(
          JSON.stringify({
            event: 'negotiations_digest',
            status: result.status,
            runId: result.runId || null,
          }),
        )
      return result
    })
    .catch((error) => {
      console.error(
        JSON.stringify({
          event: 'negotiations_digest_failed',
          code: error?.code || 'error',
        }),
      )
      return { status: 'failed' }
    })
    .finally(() => {
      digestInFlight = null
    })
  return digestInFlight
}

export async function startNotificationWorker(env = process.env) {
  validateRuntimeConfig(env)
  const email = emailConfigured(env)
  const push = pushConfigured(env)
  if (!email && !push) {
    throw new Error(
      'The notification worker requires SMTP_HOST and EMAIL_FROM, or VAPID keys.',
    )
  }
  const sweep = async () => {
    await requeueExpiredPushLeases()
    if (email) {
      await requeueExpiredLeases()
      await requeueExpiredExternalLeases()
      await redactExpiredExternalAddresses(env)
    }
  }
  await sweep()
  await scheduleDueNotifications({ env })
  checkNegotiationDigest(env)
  let lastScheduleHour = new Date().toISOString().slice(0, 13)
  let lastLeaseSweep = Date.now()
  const pollMs = Math.max(
    positiveNumber(env.EMAIL_WORKER_POLL_MS, 15_000, { integer: true }),
    1_000,
  )
  console.log(
    JSON.stringify({ event: 'email_worker_started', pollMs, email, push }),
  )
  while (true) {
    const hour = new Date().toISOString().slice(0, 13)
    if (hour !== lastScheduleHour) {
      await scheduleDueNotifications({ env })
      checkNegotiationDigest(env)
      lastScheduleHour = hour
    }
    if (Date.now() - lastLeaseSweep >= 60_000) {
      await sweep()
      lastLeaseSweep = Date.now()
    }
    const reminders = await runDueEventReminderJobs({ env })
    if (reminders.processed) {
      console.log(
        JSON.stringify({
          event: 'event_reminder_jobs',
          count: reminders.processed,
        }),
      )
    }
    if (push) {
      const pushed = await runPushBatch(env)
      if (pushed.processed) {
        console.log(
          JSON.stringify({
            event: 'push_worker_batch',
            count: pushed.processed,
          }),
        )
      }
    }
    if (email) {
      const result = await runNotificationBatch(env)
      if (result.processed) {
        console.log(
          JSON.stringify({
            event: 'email_worker_batch',
            count: result.processed,
          }),
        )
      }
    }
    await sleep(pollMs)
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : null
if (invokedPath === fileURLToPath(import.meta.url)) {
  startNotificationWorker().catch((error) => {
    console.error(
      JSON.stringify({
        event: 'email_worker_failed',
        code: error.code || 'error',
      }),
    )
    process.exitCode = 1
  })
}
