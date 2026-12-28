import { WORKING_GROUPS } from '../../../shared/workingGroups.js'
import { safeActionUrl } from './inbox.js'
import { dispatchNotification } from './dispatcher.js'
import { verifiedMemberIds } from './triggers.js'

function sameIds(left, right) {
  const a = [...left].map(String).sort()
  const b = [...right].map(String).sort()
  return a.length === b.length && a.every((id, index) => id === b[index])
}

function canBroadcast(access) {
  return (
    access?.role === 'admin' ||
    access?.role === 'focal_point' ||
    access?.capabilities?.includes('notifications.send')
  )
}

function groupChoice(slug, name) {
  return {
    type: 'working_group',
    ids: [slug],
    label: name || slug,
  }
}

/** Scopes this person is allowed to alert. Contact points only reach their groups. */
export function alertChoices(access) {
  if (canBroadcast(access)) {
    return {
      canSend: true,
      scopes: [
        { type: 'all_active', ids: [], label: 'All verified members' },
        ...WORKING_GROUPS.map((group) => groupChoice(group.slug, group.name)),
      ],
    }
  }
  const scopes = []
  const seen = new Set()
  for (const item of access?.wgAssignments || []) {
    if (!item?.wgSlug || seen.has(item.wgSlug)) continue
    const known = WORKING_GROUPS.find((group) => group.slug === item.wgSlug)
    if (!known) continue
    seen.add(item.wgSlug)
    scopes.push(groupChoice(known.slug, known.name))
  }
  return { canSend: scopes.length > 0, scopes }
}

export function matchAlertScope(access, scope) {
  const type = String(scope?.type || '')
  const ids = Array.isArray(scope?.ids)
    ? scope.ids.map(String).filter(Boolean).slice(0, 5)
    : []
  return (
    alertChoices(access).scopes.find(
      (choice) => choice.type === type && sameIds(choice.ids, ids),
    ) || null
  )
}

export function alertInput(body) {
  const title = String(body?.title || '')
    .trim()
    .slice(0, 160)
  const message = String(body?.message || '')
    .trim()
    .slice(0, 500)
  const reason = String(body?.reason || '')
    .trim()
    .slice(0, 500)
  if (title.length < 2 || message.length < 2) {
    throw new Error('A title and message are required.')
  }
  if (reason.length < 8) {
    throw new Error('Give a reason of at least 8 characters for this send.')
  }
  return {
    title,
    message,
    reason,
    actionUrl: safeActionUrl(body?.actionUrl || '/'),
  }
}

export async function sendScopedAlert({
  access,
  input,
  scope,
  actorId,
  campaignId,
  env = process.env,
}) {
  const matched = matchAlertScope(access, scope)
  if (!matched) {
    const error = new Error('That recipient scope is not yours to alert.')
    error.status = 403
    error.code = 'forbidden'
    throw error
  }
  const recipients = await verifiedMemberIds(
    matched.type === 'working_group' ? { wg: matched.ids[0] } : {},
  )
  const result = await dispatchNotification(
    {
      recipients,
      excludeAccountId: actorId,
      category:
        matched.type === 'working_group' ? 'group_mail' : 'announcement',
      kind: 'manual_alert',
      title: input.title,
      body: input.message,
      scopeLabel: matched.label,
      actionUrl: input.actionUrl || '/',
      actionLabel: 'Open YOUNGO Hub',
      sourceType: 'manual_alert',
      sourceId: campaignId,
      dedupeBase: `manual:${campaignId}`,
      actorId,
    },
    env,
  )
  return { scope: { type: matched.type, ids: matched.ids }, ...result }
}
