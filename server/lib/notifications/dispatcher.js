import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { appOrigin } from '../config.js'
import { getPool } from '../db.js'
import {
  joinedWorkingGroupSql,
  joinedWorkingGroupsFixture,
} from '../wgMembership.js'
import { readJson } from '../jsonFile.js'
import { emailConfigured } from './config.js'
import { createInboxNotification, safeActionUrl } from './inbox.js'
import { enqueuePush } from './pushQueue.js'
import { enqueueNotification } from './store.js'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../data',
)
const SCOPES = ['all_active', 'working_group', 'team', 'account_ids']
const INACTIVE = ['expired', 'terminated', 'rejected']

/**
 * Active Hub accounts in a scope. Eligibility only; channel preferences are
 * checked at delivery so a member can change their mind after it is queued.
 */
export async function resolveRecipients(scope = { type: 'all_active' }) {
  if (!SCOPES.includes(scope?.type)) throw new Error('Invalid recipient scope.')
  const ids = Array.isArray(scope.ids) ? scope.ids.map(String) : []
  if (scope.type !== 'all_active' && !ids.length) return []
  const pool = getPool()
  if (pool) {
    const filters = {
      all_active: 'true',
      working_group: joinedWorkingGroupSql('a', '$1'),
      team: 'a.team_roles && $1::text[]',
      account_ids: 'a.id::text = ANY($1::text[])',
    }
    const { rows } = await pool.query(
      `SELECT a.id FROM hub_accounts a
        WHERE a.hub_access_status='active'
          AND COALESCE(a.membership_status, 'active') NOT IN ('expired','terminated','rejected')
          AND ${filters[scope.type]}`,
      scope.type === 'all_active' ? [] : [ids],
    )
    return rows.map((row) => String(row.id))
  }
  return readJson(path.join(dataDir, 'hub-accounts.json'), [])
    .filter((account) => {
      const status = account.hub_access_status ?? account.hubAccessStatus
      const membership = account.membership_status ?? account.membershipStatus
      if (status !== 'active' || INACTIVE.includes(membership)) return false
      if (scope.type === 'all_active') return true
      if (scope.type === 'working_group')
        return joinedWorkingGroupsFixture(account.id).some((v) =>
          ids.includes(String(v)),
        )
      if (scope.type === 'team')
        return (account.team_roles ?? account.teamRoles ?? []).some((v) =>
          ids.includes(String(v)),
        )
      return ids.includes(String(account.id))
    })
    .map((account) => String(account.id))
}

/**
 * Create one notification per recipient and queue its channels.
 *
 * `dedupeBase` makes the whole event idempotent: re-publishing, retries and
 * worker restarts cannot notify the same person twice about the same event.
 * Payloads are checked for credentials and contact fields before storage.
 */
export async function dispatchNotification(event, env = process.env) {
  const recipients = [
    ...new Set((event.recipients || []).filter(Boolean).map(String)),
  ].filter((id) => id !== String(event.excludeAccountId || ''))
  const channels = { inApp: true, push: true, email: true, ...event.channels }
  const result = {
    recipients: recipients.length,
    created: 0,
    push: 0,
    email: 0,
  }
  if (!event.dedupeBase) throw new Error('A deduplication base is required.')
  const actionUrl = safeActionUrl(event.actionUrl)
  const absoluteUrl = `${appOrigin(env)}${actionUrl}`
  for (const accountId of recipients) {
    const deduplicationKey = `${event.dedupeBase}:${accountId}`
    const inbox = await createInboxNotification({
      accountId,
      category: event.category,
      kind: event.kind,
      priority: event.priority,
      title: event.title,
      body: event.body,
      scopeLabel: event.scopeLabel,
      actionUrl,
      actionLabel: event.actionLabel,
      sourceType: event.sourceType,
      sourceId: event.sourceId,
      deduplicationKey,
      actorId: event.actorId,
      expiresAt: event.expiresAt,
    })
    // An existing inbox row means this event already fanned out.
    if (!inbox.created) continue
    result.created += 1
    if (channels.push) {
      const queued = await enqueuePush({
        accountId,
        notificationId: inbox.item.id,
        category: event.category,
        deduplicationKey,
        payload: {
          title: inbox.item.title,
          body: [event.scopeLabel, inbox.item.body]
            .filter(Boolean)
            .join(' · ')
            .slice(0, 180),
          url: actionUrl,
          priority: inbox.item.priority,
          expiresAt: inbox.item.expiresAt,
        },
      })
      if (queued.created) result.push += 1
    }
    if (channels.email && emailConfigured(env)) {
      const queued = await enqueueNotification({
        accountId,
        category: event.category,
        templateKey: event.category,
        sourceType: event.sourceType || 'notification',
        sourceId: event.sourceId,
        deduplicationKey: `email:${deduplicationKey}`,
        payload: {
          title: inbox.item.title,
          message: inbox.item.body || inbox.item.title,
          actionUrl: absoluteUrl,
          actionLabel: inbox.item.actionLabel || 'Open YOUNGO Hub',
          ...(inbox.item.expiresAt ? { expiresAt: inbox.item.expiresAt } : {}),
        },
      })
      if (queued.created) result.email += 1
    }
  }
  return result
}

/**
 * Use from triggers that sit beside a user action. A notification problem is
 * logged and swallowed so it can never fail the publish, assignment or filing
 * that caused it.
 */
export async function notifySafely(eventOrFactory, env = process.env) {
  try {
    const event =
      typeof eventOrFactory === 'function'
        ? await eventOrFactory()
        : eventOrFactory
    if (!event) return null
    return await dispatchNotification(event, env)
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: 'notification_dispatch_failed',
        source: null,
        message: error.message,
      }),
    )
    return null
  }
}
