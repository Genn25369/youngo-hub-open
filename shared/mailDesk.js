import { MAIL_RECIPIENT_LIMIT, parseMailboxList } from './mailAddress.js'

/** Who may draft Hub mail, and which audience that draft may name. */

export const GROUP_MAIL_ROLES = new Set([
  'contact',
  'contact_point',
  'lead',
  'liaison',
])

function active(claim) {
  return !claim?.status || claim.status === 'active'
}

export function mailReach({
  role = 'member',
  claims = [],
  wgAssignments = [],
  operationalLiaison = false,
  externalSend = false,
} = {}) {
  const wgSlugs = []
  const add = (slug) => {
    const value = String(slug || '').trim()
    if (value && !wgSlugs.includes(value)) wgSlugs.push(value)
  }
  for (const claim of claims) {
    if (!active(claim)) continue
    if (claim.kind === 'wg_contact') add(claim.wgSlug)
  }
  for (const assignment of wgAssignments) {
    if (GROUP_MAIL_ROLES.has(assignment.role)) add(assignment.wgSlug)
  }
  const focal =
    role === 'focal_point' ||
    claims.some((claim) => claim.kind === 'focal_point' && active(claim))
  const everyone = role === 'admin' || focal || Boolean(operationalLiaison)
  const canDraft = everyone || wgSlugs.length > 0
  return {
    canDraft,
    everyone,
    wgSlugs,
    // Passed in from mail.external.send. Never copied from everyone or a
    // working-group role.
    canSendExternal: Boolean(externalSend) && canDraft,
  }
}

const ACCOUNT_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function reject(code, message) {
  const error = new Error(message)
  error.code = code
  throw error
}

function externalKeys(scope) {
  const parsed = parseMailboxList(scope?.externalEmails)
  if (parsed.invalid)
    reject(
      'validation',
      'One or more addresses are not a single mailbox. Use commas, semicolons, or new lines between addresses.',
    )
  return parsed.keys
}

export function assertMailScope(reach, scope, knownSlugs) {
  const type = String(scope?.type || '')
  const addresses = externalKeys(scope)
  if (type !== 'individual' && addresses.length) {
    reject(
      'validation',
      'External addresses can only be added when writing to selected people.',
    )
  }
  if (addresses.length && !reach?.canSendExternal) {
    reject(
      'scope_forbidden',
      'This account cannot send to addresses outside the Hub.',
    )
  }
  if (addresses.length > MAIL_RECIPIENT_LIMIT) {
    reject(
      'validation',
      'Choose at most 20 recipients, including addresses and people from the directory.',
    )
  }
  if (type === 'individual') {
    const accountIds = [
      ...new Set(
        (Array.isArray(scope?.accountIds) ? scope.accountIds : [])
          .map((id) =>
            String(id || '')
              .trim()
              .toLowerCase(),
          )
          .filter(Boolean),
      ),
    ]
    if (accountIds.length > MAIL_RECIPIENT_LIMIT) {
      reject(
        'validation',
        'Choose at most 20 recipients, including addresses and people from the directory.',
      )
    }
    if (
      (!accountIds.length && !addresses.length) ||
      accountIds.some((id) => !ACCOUNT_ID.test(id))
    ) {
      reject('validation', 'Choose people from the list for this mandate.')
    }
    return {
      type: 'individual',
      wgSlug: null,
      accountIds,
      externalEmails: addresses,
    }
  }
  if (type === 'constituency') {
    if (!reach.everyone) {
      const error = new Error(
        'This mandate can only write to its own working groups.',
      )
      error.code = 'scope_forbidden'
      throw error
    }
    return { type: 'constituency', wgSlug: null }
  }
  if (type === 'working_group') {
    const wgSlug = String(scope?.wgSlug || '').trim()
    if (!wgSlug || (knownSlugs && !knownSlugs.has(wgSlug))) {
      const error = new Error('Choose a working group.')
      error.code = 'validation'
      throw error
    }
    if (!reach.everyone && !reach.wgSlugs.includes(wgSlug)) {
      const error = new Error(
        'This mandate can only write to its own working groups.',
      )
      error.code = 'scope_forbidden'
      throw error
    }
    return { type: 'working_group', wgSlug }
  }
  const error = new Error('Choose a recipient scope.')
  error.code = 'validation'
  throw error
}

export function shouldOfferMailDesk(account) {
  if (!account) return false
  const assignments = account.access?.wgAssignments || []
  return (
    account.role === 'admin' ||
    account.role === 'focal_point' ||
    account.role === 'wg_contact' ||
    Boolean(account.isFocalPoint) ||
    Boolean(account.isWgContact) ||
    assignments.some((item) => GROUP_MAIL_ROLES.has(item.role))
  )
}
