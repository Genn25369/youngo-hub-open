/**
 * Provision a COY organizer mandate-holder account (wg_contact on slug `coy`).
 *
 * Prefer the official roster + `npm run seed-mandate-accounts` when the
 * organizer email is already on `data/mandate-roster.json`. Use this script
 * when COY organizers need Hub access before the roster file is updated.
 *
 * Usage:
 *   DATABASE_URL=... \
 *   COY_ORGANIZER_EMAIL=organizer@example.org \
 *   COY_ORGANIZER_NAME='COY Organizer' \
 *   MANDATE_PASSWORD='...' \
 *   node scripts/admin/provision-coy-organizer.js
 *
 * Production also requires MANDATE_CONFIRM_PRODUCTION=1.
 *
 * Optional:
 *   COY_ORGANIZER_EMAILS=a@x,b@y   provision several (shared password/name pattern)
 */
import { createAccount, findAccountByEmail } from '../../server/lib/accounts.js'
import { hashPassword } from '../../server/lib/password.js'
import {
  setAccountFields,
  upsertWgProgress,
} from '../../server/lib/lifecycle.js'
import { syncWgAssignment } from '../../server/lib/access.js'
import { recordAudit } from '../../server/lib/audit.js'
import { getPool } from '../../server/lib/db.js'
import { POLICY_VERSION } from '../../src/content/membershipPolicy.js'
import {
  PRIVACY_VERSION,
  CONSENT_STATEMENT,
} from '../../shared/privacyNotice.js'

const PASSWORD = String(process.env.MANDATE_PASSWORD || '')
const NOW = new Date().toISOString()
const WG_SLUG = 'coy'

function splitName(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (!parts.length) return { firstName: 'COY', lastName: 'Organizer' }
  if (parts.length === 1) return { firstName: parts[0], lastName: 'Organizer' }
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') }
}

function organizerEmails() {
  const multi = String(process.env.COY_ORGANIZER_EMAILS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
  if (multi.length) return multi
  const single = String(process.env.COY_ORGANIZER_EMAIL || '')
    .trim()
    .toLowerCase()
  if (!single) {
    throw new Error(
      'Set COY_ORGANIZER_EMAIL or COY_ORGANIZER_EMAILS (comma-separated).',
    )
  }
  return [single]
}

function assertReady() {
  if (PASSWORD.length < 10) {
    throw new Error('MANDATE_PASSWORD must be at least 10 characters.')
  }
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.MANDATE_CONFIRM_PRODUCTION !== '1'
  ) {
    throw new Error('Refusing production without MANDATE_CONFIRM_PRODUCTION=1.')
  }
  if (!getPool()) {
    throw new Error('DATABASE_URL is required.')
  }
}

async function resetPassword(accountId) {
  const { salt, hash } = await hashPassword(PASSWORD)
  await getPool().query(
    `UPDATE hub_accounts SET password_hash = $1, password_salt = $2 WHERE id = $3`,
    [hash, salt, accountId],
  )
}

async function ensureAccount(email, displayName) {
  const existing = await findAccountByEmail(email)
  if (existing) {
    await resetPassword(existing.id)
    return { account: existing, created: false }
  }
  const { firstName, lastName } = splitName(displayName)
  await createAccount({
    entityType: 'individual',
    membershipTrack: 'constituency_work',
    email,
    password: PASSWORD,
    firstName,
    lastName,
    name: displayName,
    phone: null,
    gender: 'Prefer not to say',
    ageBand: '18_35',
    dateOfBirth: '2000-01-15',
    minorityGroups: [],
    minorityOther: null,
    region: null,
    nationality: null,
    country: null,
    motivation: 'COY organizer mandate holder for Hub live session alerts.',
    organizationName: null,
    organizationType: null,
    isUnfcccAdmitted: false,
    dcpName: null,
    under18: false,
    guardianName: null,
    guardianEmail: null,
    guardianConsent: false,
    coiDeclared: true,
    coiDetails: null,
    policiesAccepted: true,
    membershipPolicyVersion: POLICY_VERSION,
    constituencyWorkStatus: 'active',
    acceptCodeOfConduct: true,
    acceptDataProtection: true,
    acceptPrinciples: true,
    acceptCoiPolicy: true,
    memberOfAccreditedNgo: false,
    youthAffiliation: null,
    orgOperateIn: null,
    orgWebsite: null,
    orgSocial: null,
    orgMission: null,
    dcpEmail: null,
    dcpPhone: null,
    ycpName: null,
    ycpEmail: null,
    ycpPhone: null,
    privacyConsent: true,
    privacyNoticeVersion: PRIVACY_VERSION,
    privacyConsentAt: NOW,
    privacyConsentStatement: CONSENT_STATEMENT,
    memberStatus: 'pending_course',
    role: 'member',
    wgInterests: [WG_SLUG],
  })
  const row = await findAccountByEmail(email)
  if (!row) throw new Error(`Failed to create account for ${email}`)
  return { account: row, created: true }
}

async function applyCoyMandate(account) {
  const accountId = account.id
  const protectedRoles = new Set(['admin', 'ngo_admin', 'focal_point'])
  const currentRole = account.role || 'member'
  const nextRole = protectedRoles.has(currentRole) ? currentRole : 'wg_contact'
  const interests = Array.from(
    new Set([...(account.wg_interests || account.wgInterests || []), WG_SLUG]),
  )

  await setAccountFields(accountId, {
    role: nextRole,
    member_status: 'verified',
    hub_access_status: 'active',
    membership_status: 'active',
    email_verified_at:
      account.email_verified_at || account.emailVerifiedAt || NOW,
    verified_at: NOW,
    verified_by: 'coy_organizer_provision',
    course_passed_at: NOW,
    course_score: 100,
    wg_interests: interests,
  })

  await upsertWgProgress(accountId, WG_SLUG, {
    presentation_ok: true,
    rules_ok: true,
    status: 'active',
    role_in_wg: 'contact',
  })
  await syncWgAssignment({
    accountId,
    wgSlug: WG_SLUG,
    role: 'contact',
    status: 'active',
    assignedBy: accountId,
  })

  await recordAudit({
    actorId: accountId,
    action: 'account.coy_organizer_provisioned',
    targetType: 'account',
    targetId: accountId,
    after: {
      role: nextRole,
      wgSlug: WG_SLUG,
      verifiedBy: 'coy_organizer_provision',
    },
    reason:
      'COY organizer mandate holder provisioned for Hub section and live session alerts.',
  })
}

async function main() {
  assertReady()
  const emails = organizerEmails()
  const displayName =
    String(process.env.COY_ORGANIZER_NAME || '').trim() || 'COY Organizer'
  const results = []

  for (const email of emails) {
    const name =
      emails.length === 1
        ? displayName
        : `${displayName} (${email.split('@')[0]})`
    const { account, created } = await ensureAccount(email, name)
    await applyCoyMandate(account)
    results.push({ email, id: account.id, created })
    console.log(
      `${created ? 'created' : 'updated'} ${email} → wg_contact on coy (${account.id})`,
    )
  }

  console.log(JSON.stringify({ ok: true, count: results.length, results }))
  await getPool().end()
}

main().catch((error) => {
  console.error(error.message || error)
  process.exitCode = 1
})
