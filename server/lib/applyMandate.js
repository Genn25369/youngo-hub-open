import { findAccountById } from './accounts.js'
import { syncWgAssignment } from './access.js'
import { hasAuditEntry, recordAudit } from './audit.js'
import { setAccountFields, upsertWgProgress } from './lifecycle.js'
import { loadMandateRoster, plannedMandateActions } from './mandateRoster.js'

const APPLIED = 'account.mandate_self_verified'

function rosterSource() {
  return `mandate_roster_${loadMandateRoster().source?.year || 2026}`
}

/**
 * Give an account the role and groups the official roster lists for it.
 *
 * Each roster version applies to an account once. Later sign-ins change
 * nothing, so an administrator who ends an appointment is not overruled by the
 * roster. A new roster version applies once more; `force` is for the operator
 * script only.
 */
export async function applyMandateFromRoster(
  accountId,
  { requestId, force = false } = {},
) {
  const row = await findAccountById(accountId)
  if (!row) return { matched: false, applied: false }
  const plan = plannedMandateActions(row)
  if (!plan.matched) return { matched: false, applied: false, claims: [] }
  if (!plan.fields) {
    return {
      matched: true,
      applied: false,
      blocked: plan.blocked,
      emailVerified: plan.emailVerified,
      claims: plan.claims,
    }
  }

  const source = rosterSource()
  if (
    !force &&
    (await hasAuditEntry({
      action: APPLIED,
      targetId: accountId,
      after: { verifiedBy: source },
    }))
  ) {
    return {
      matched: true,
      applied: false,
      alreadyApplied: true,
      claims: plan.claims,
    }
  }

  const updated = await setAccountFields(accountId, plan.fields)
  for (const assignment of plan.wgAssignments) {
    await upsertWgProgress(accountId, assignment.wgSlug, {
      presentation_ok: true,
      rules_ok: true,
      status: 'active',
      role_in_wg: 'contact',
    })
    await syncWgAssignment({
      accountId,
      wgSlug: assignment.wgSlug,
      role: 'contact',
      status: 'active',
      assignedBy: accountId,
    })
  }

  await recordAudit({
    actorId: accountId,
    action: APPLIED,
    targetType: 'account',
    targetId: accountId,
    before: { role: row.role },
    after: {
      role: plan.fields.role,
      wgAssignments: plan.wgAssignments,
      verifiedBy: source,
    },
    reason:
      'Official WG/OT roster email match after the account holder confirmed the inbox.',
    requestId: requestId || null,
  })

  return {
    matched: true,
    applied: true,
    account: updated,
    claims: plan.claims,
    wgAssignments: plan.wgAssignments,
  }
}
