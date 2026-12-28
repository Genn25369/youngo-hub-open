import assert from 'node:assert/strict'
import test from 'node:test'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateRegistration } from '../server/lib/accounts.js'
import { applyMandateFromRoster } from '../server/lib/applyMandate.js'
import {
  consumePasswordResetToken,
  createPasswordResetToken,
} from '../server/lib/passwordReset.js'
import { MANDATE_COHORTS } from '../shared/mandateJoin.js'
import { portalSeats } from '../shared/ngoSeats.js'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../data',
)
const file = (name) => path.join(dataDir, `${name}.json`)
const read = (name) => JSON.parse(readFileSync(file(name), 'utf8'))

/** Replace local fixture stores for one test, then put them back. */
function stores(t, contents) {
  const backups = Object.keys(contents).map((name) => [
    name,
    existsSync(file(name)) ? readFileSync(file(name), 'utf8') : null,
  ])
  mkdirSync(dataDir, { recursive: true })
  for (const [name, value] of Object.entries(contents))
    writeFileSync(file(name), JSON.stringify(value))
  t.after(() => {
    for (const [name, content] of backups) {
      if (content == null) rmSync(file(name), { force: true })
      else writeFileSync(file(name), content)
    }
  })
}

const person = (fields = {}) => ({
  id: 'roster-person',
  email: 'roster-person@example.invalid',
  password_hash: 'x',
  password_salt: 'x',
  name: 'Synthetic Person',
  entity_type: 'individual',
  membership_track: 'network',
  member_status: 'verified',
  hub_access_status: 'active',
  membership_status: 'active',
  role: 'member',
  team_roles: [],
  wg_interests: [],
  email_verified_at: '2026-01-01T00:00:00.000Z',
  ...fields,
})

test('the roster gives a role once and never overrules an administrator', async (t) => {
  stores(t, {
    'hub-accounts': [person()],
    'wg-progress': [],
    'governance-audit': [],
    'mandate-roster': {
      source: { year: 2026, version: 'synthetic' },
      mandates: [
        {
          email: 'roster-person@example.invalid',
          name: 'Synthetic Person',
          kind: 'wg_contact',
          wgSlug: 'ace',
        },
      ],
    },
  })
  assert.equal((await applyMandateFromRoster('roster-person')).applied, true)
  assert.equal(read('hub-accounts')[0].role, 'wg_contact')

  // An administrator ends the appointment.
  writeFileSync(file('hub-accounts'), JSON.stringify([person()]))
  writeFileSync(file('wg-progress'), '[]')
  const again = await applyMandateFromRoster('roster-person')
  assert.equal(again.applied, false)
  assert.equal(again.alreadyApplied, true)
  assert.equal(read('hub-accounts')[0].role, 'member')
  assert.deepEqual(read('wg-progress'), [])

  const operator = await applyMandateFromRoster('roster-person', {
    force: true,
  })
  assert.equal(operator.applied, true)
})

test('resetting a password also clears the temporary-password step', async (t) => {
  stores(t, {
    'hub-accounts': [person({ must_change_password: true })],
    'hub-sessions': [],
    'password-reset-tokens': [],
  })
  const { rawToken } = await createPasswordResetToken(
    'roster-person@example.invalid',
  )
  await consumePasswordResetToken(rawToken, 'a-new-synthetic-password')
  assert.equal(read('hub-accounts')[0].must_change_password, false)
})

test('role invite sign-up stops for anyone under 18', () => {
  const slug = Object.values(MANDATE_COHORTS)[0].slug
  const register = (dateOfBirth) =>
    validateRegistration({
      mandateCohort: slug,
      firstName: 'Synthetic',
      lastName: 'Person',
      email: 'invited@example.invalid',
      password: 'a-synthetic-password',
      passwordConfirm: 'a-synthetic-password',
      membershipPolicyVersion: 'test',
      acceptMandateTerms: true,
      dateOfBirth,
    })
  const birthday = (years) => {
    const date = new Date()
    date.setUTCFullYear(date.getUTCFullYear() - years)
    date.setUTCDate(date.getUTCDate() - 2)
    return date.toISOString().slice(0, 10)
  }
  assert.match(register('').fields.dateOfBirth, /required/)
  assert.match(register('not-a-date').fields.dateOfBirth, /valid/)
  const stopped = register(birthday(17))
  assert.equal(stopped.data, undefined)
  assert.match(stopped.fields.dateOfBirth, /under 18/i)
  assert.equal(register(birthday(20)).data.ageBand, '18_35')
  assert.equal(register(birthday(40)).data.ageBand, '35_plus')
})

test('portal seats rank by role and leave out affiliate links', () => {
  const seat = (org, role, accepted, status = 'active') => ({
    org_account_id: org,
    member_account_id: 'me',
    seat_role: role,
    status,
    accepted_at: accepted,
  })
  assert.deepEqual(
    portalSeats(
      [
        seat('affiliated', 'affiliate', '2026-12-01'),
        seat('viewed', 'viewer', '2026-11-01'),
        seat('older', 'representative', '2026-01-01'),
        seat('newer', 'representative', '2026-02-01'),
        seat('left', 'owner', '2026-03-01', 'revoked'),
      ],
      'me',
    ).map((item) => item.org_account_id),
    ['newer', 'older', 'viewed'],
  )
})
