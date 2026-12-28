import webPush from './webPush.js'
import {
  listSubscriptionsForAccounts,
  pruneEndpoints,
  toWebPushSubscription,
} from './pushStore.js'

/**
 * Deliver a web-push payload to the given Hub accounts. Shared by the admin
 * push router and the COY organizer announce flow.
 */
export async function deliverPushPayload({
  accountIds,
  title,
  body,
  url = '/groups/coy',
  tag = 'coy-session',
  icon = '/icons/icon-192.png',
  badge = '/icons/icon-72.png',
  notificationId = null,
  requireInteraction = false,
}) {
  const vapidPublicKey = process.env.VAPID_PUBLIC_KEY
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY
  if (!vapidPublicKey || !vapidPrivateKey) {
    return { sent: 0, failed: 0, pruned: 0, total: 0, configured: false }
  }

  // The worker process never loads routes/push.js, so VAPID details must be
  // set here too; without them web-push sends no Authorization header and
  // every push service answers 401.
  webPush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:admin@youngo-hub.org',
    vapidPublicKey,
    vapidPrivateKey,
  )

  const rows = await listSubscriptionsForAccounts(accountIds)
  if (!rows.length) {
    return { sent: 0, failed: 0, pruned: 0, total: 0, configured: true }
  }

  const payload = JSON.stringify({
    title,
    body,
    icon,
    badge,
    tag,
    data: { url, ...(notificationId ? { notificationId } : {}) },
    requireInteraction: Boolean(requireInteraction),
  })

  const results = []
  for (let offset = 0; offset < rows.length; offset += 10) {
    results.push(
      ...(await Promise.allSettled(
        rows.slice(offset, offset + 10).map(async (row) =>
          webPush.sendNotification(toWebPushSubscription(row), payload, {
            timeout: 10_000,
          }),
        ),
      )),
    )
  }

  const expired = []
  results.forEach((result, index) => {
    const status =
      result.status === 'rejected' ? result.reason?.statusCode : null
    if (status === 404 || status === 410) expired.push(rows[index].endpoint)
  })
  if (expired.length) await pruneEndpoints(expired)

  return {
    sent: results.filter((r) => r.status === 'fulfilled').length,
    failed: results.filter((r) => r.status === 'rejected').length,
    pruned: expired.length,
    total: rows.length,
    configured: true,
  }
}
