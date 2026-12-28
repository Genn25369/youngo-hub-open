import test from 'node:test'
import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from '../server/app.js'
import { createSession } from '../server/lib/accounts.js'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../data',
)
const files = [
  'hub-accounts.json',
  'hub-sessions.json',
  'member-profiles.json',
  'member-profile-photos.json',
  'wg-progress.json',
  'ngo-seats.json',
  'governance-audit.json',
]

function account(id, overrides = {}) {
  return {
    id,
    email: `${id}@example.org`,
    password_hash: 'hash',
    password_salt: 'salt',
    name: id,
    entity_type: 'individual',
    membership_track: 'network',
    country: 'Kenya',
    member_status: 'verified',
    hub_access_status: 'active',
    membership_status: 'active',
    role: 'member',
    team_roles: [],
    wg_interests: [],
    course_passed_at: '2026-01-01T00:00:00.000Z',
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const shared = (id, extra = {}) => ({
  account_id: id,
  directory_visibility: 'members',
  expertise_tags: [],
  show_country: false,
  show_organization: false,
  show_working_groups: true,
  show_roles: true,
  ...extra,
})

test('organisations join the member directory with public details and opted-in representatives', async (t) => {
  const backups = new Map(
    files.map((name) => {
      const file = path.join(dataDir, name)
      return [file, existsSync(file) ? readFileSync(file, 'utf8') : null]
    }),
  )
  t.after(() => {
    for (const [file, content] of backups) {
      if (content == null) rmSync(file, { force: true })
      else writeFileSync(file, content)
    }
  })
  mkdirSync(dataDir, { recursive: true })
  const write = (name, value) =>
    writeFileSync(path.join(dataDir, name), JSON.stringify(value, null, 2))
  write('hub-accounts.json', [
    account('viewer'),
    account('rep-on', { name: 'Rep On' }),
    account('rep-off', { name: 'Rep Off' }),
    account('org-listed', {
      name: 'Casey Contact',
      entity_type: 'organization',
      organization_name: 'Tide Youth Network',
      organization_type: 'unfccc_admitted',
      org_mission: 'Coastal youth adaptation projects.',
      org_operate_in: 'Pacific islands',
      org_website: 'https://tide.example.org',
      dcp_email: 'dcp@tide.example.org',
      dcp_phone: '+679 000 0000',
      region: 'Asia-Pacific',
    }),
    account('org-hidden', {
      name: 'Hidden Contact',
      entity_type: 'organization',
      organization_name: 'Quiet Collective',
    }),
    account('org-unverified', {
      entity_type: 'organization',
      organization_name: 'Pending Org',
      member_status: 'pending',
    }),
  ])
  write('hub-sessions.json', [])
  write('member-profiles.json', [
    shared('rep-on', { display_name: 'Rep On', show_organization: true }),
    shared('rep-off', { display_name: 'Rep Off' }),
    shared('org-hidden', { directory_visibility: 'private' }),
  ])
  write('member-profile-photos.json', [])
  write('wg-progress.json', [])
  write('ngo-seats.json', [
    {
      id: 's1',
      org_account_id: 'org-listed',
      member_account_id: 'rep-on',
      email: 'rep-on@example.org',
      seat_role: 'owner',
      status: 'active',
    },
    {
      id: 's2',
      org_account_id: 'org-listed',
      member_account_id: 'rep-off',
      email: 'rep-off@example.org',
      seat_role: 'representative',
      status: 'active',
    },
  ])
  write('governance-audit.json', [])

  const headers = { 'x-session-token': (await createSession('viewer')).token }
  const server = createApp({ env: {} }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(
    () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  )
  const origin = `http://127.0.0.1:${server.address().port}`
  const get = async (query) => {
    const response = await fetch(`${origin}/api/member/people${query}`, {
      headers,
    })
    assert.equal(response.status, 200)
    return response.json()
  }

  const all = await get('')
  assert.deepEqual(
    all.items.map((item) => [item.kind, item.displayName]),
    [
      ['person', 'Rep Off'],
      ['person', 'Rep On'],
      ['organisation', 'Tide Youth Network'],
    ],
    'listed organisation appears; hidden and unverified ones do not',
  )

  const org = all.items.find((item) => item.kind === 'organisation')
  assert.equal(org.unfcccAdmitted, true)
  assert.equal(org.operatesIn, 'Pacific islands')
  assert.equal(org.website, 'https://tide.example.org/')
  assert.equal(org.bio, 'Coastal youth adaptation projects.')
  const text = JSON.stringify(org)
  for (const secret of ['Casey Contact', 'dcp@tide', '+679', 'example.org"'])
    assert.ok(!text.includes(secret), `organisation card leaks ${secret}`)
  assert.deepEqual(
    org.representatives,
    [{ id: 'rep-on', name: 'Rep On', seatRole: 'owner' }],
    'only representatives who show their organisation are listed',
  )

  const repOn = all.items.find((item) => item.id === 'rep-on')
  assert.deepEqual(repOn.organization, {
    id: 'org-listed',
    name: 'Tide Youth Network',
    seatRole: 'owner',
  })
  assert.equal(
    all.items.find((item) => item.id === 'rep-off').organization,
    null,
  )

  assert.deepEqual(
    (await get('?kind=organisations')).items.map((item) => item.id),
    ['org-listed'],
  )
  assert.ok(
    (await get('?kind=people')).items.every((item) => item.kind === 'person'),
  )
  assert.equal(
    (await get('?search=Casey')).total,
    0,
    "a contact person's name does not find their organisation",
  )
  assert.deepEqual(
    (await get('?search=coastal')).items.map((item) => item.id),
    ['org-listed'],
  )

  const detail = await fetch(`${origin}/api/member/people/org-listed`, {
    headers,
  })
  assert.equal(detail.status, 200)
  assert.equal((await detail.json()).person.kind, 'organisation')
  const hidden = await fetch(`${origin}/api/member/people/org-hidden`, {
    headers,
  })
  assert.equal(hidden.status, 404)
})
