import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { startTestHub } from '../../scripts/ci/runtime.mjs'

// Who can sign in, act for an organisation, or hold a working-group mandate,
// checked over HTTP against the real schema.
let hub, admin, member, contact
const made = []
const listFolder = mkdtempSync(path.join(tmpdir(), 'unfccc-'))
const listFile = path.join(listFolder, 'admitted-ngos.json')

async function account(name, fields = {}) {
  const id = randomUUID()
  made.push(id)
  const row = {
    id,
    email: `${name}-${id}@example.invalid`,
    password_hash: 'x',
    password_salt: 'x',
    name: `Synthetic ${name}`,
    entity_type: 'individual',
    membership_track: 'network',
    country: 'Kenya',
    membership_policy_version: 'test',
    member_status: 'verified',
    hub_access_status: 'active',
    membership_status: 'active',
    course_passed_at: new Date().toISOString(),
    ...fields,
  }
  const keys = Object.keys(row)
  await hub.pool.query(
    `INSERT INTO hub_accounts(${keys.join(',')}) VALUES(${keys.map((_, i) => `$${i + 1}`).join(',')})`,
    Object.values(row),
  )
  const token = randomUUID()
  await hub.pool.query(
    "INSERT INTO hub_sessions(token,account_id,expires_at) VALUES($1,$2,now()+interval '1 day')",
    [createHash('sha256').update(token).digest('hex'), id],
  )
  return { id, email: row.email, cookie: `youngo_session=${token}` }
}

const organisation = (name, fields = {}) =>
  account(name, {
    entity_type: 'organization',
    organization_name: `Synthetic ${name} ${randomUUID()}`,
    ...fields,
  })

const seat = (org, person, role, acceptedAt = new Date()) =>
  hub.pool.query(
    `INSERT INTO ngo_seats(org_account_id,member_account_id,email,name,seat_role,status,accepted_at)
     VALUES($1,$2,$3,'Synthetic',$4,'active',$5)`,
    [org.id, person.id, person.email, role, acceptedAt],
  )

const call = async (cookie, method, path, body) => {
  const { response, data } = await hub.request(path, { cookie, method, body })
  return { status: response.status, data }
}

const teamRole = (person, team) =>
  hub.pool.query(
    "INSERT INTO account_assignments(account_id,scope_type,scope_id,role,status) VALUES($1,'team',$2,'member','active')",
    [person.id, team],
  )

before(async () => {
  writeFileSync(
    listFile,
    JSON.stringify({
      downloadedAt: new Date().toISOString(),
      organisations: [
        {
          name: 'Synthetic Admitted Youth Network (SAYN)',
          website: '',
          country: 'Kenya',
          constituency: 'Youth',
        },
      ],
    }),
  )
  process.env.UNFCCC_ADMITTED_NGOS_FILE = listFile
  hub = await startTestHub()
  ;[admin, member, contact] = await Promise.all(
    ['operator', 'member', 'contact'].map((name) => hub.login(name)),
  )
})
after(async () => {
  rmSync(listFolder, { recursive: true, force: true })
  if (!hub) return
  await hub.pool.query(
    'DELETE FROM governance_audit WHERE actor_id=ANY($1::uuid[])',
    [made],
  )
  await hub.pool.query('DELETE FROM hub_accounts WHERE id=ANY($1::uuid[])', [
    made,
  ])
  await hub.close()
})

test('a stored session value is not a sign-in credential', async () => {
  const token = member.split('=')[1]
  const stored = createHash('sha256').update(token).digest('hex')
  const found = await hub.pool.query(
    'SELECT 1 FROM hub_sessions WHERE token=$1',
    [stored],
  )
  assert.equal(found.rowCount, 1)
  assert.equal((await call(member, 'GET', '/api/auth/me')).status, 200)
  assert.equal(
    (await call(`youngo_session=${stored}`, 'GET', '/api/auth/me')).status,
    401,
  )
})

test('an affiliate link never opens an organisation portal', async () => {
  const org = await organisation('affiliating')
  const person = await account('affiliate')
  await seat(org, person, 'affiliate')
  assert.equal(
    (await call(person.cookie, 'GET', '/api/member/ngo/requests')).status,
    403,
  )
  const { data } = await call(person.cookie, 'GET', '/api/auth/me')
  assert.equal(data.account.access.ngo, null)
})

test('people with several seats keep each one and cannot borrow another', async () => {
  const [first, second, stranger] = await Promise.all([
    organisation('first'),
    organisation('second'),
    organisation('stranger'),
  ])
  const person = await account('two-seats')
  await seat(first, person, 'representative', new Date('2026-01-01'))
  await seat(second, person, 'viewer', new Date('2026-06-01'))
  const base = '/api/member/ngo/requests'
  const main = await call(person.cookie, 'GET', base)
  assert.equal(main.data.orgAccountId, first.id)
  assert.equal(main.data.organisations.length, 2)
  const other = await call(person.cookie, 'GET', `${base}?orgId=${second.id}`)
  assert.equal(other.data.orgAccountId, second.id)
  assert.equal(other.data.permissions.canWriteRequests, false)
  assert.equal(
    (
      await call(person.cookie, 'POST', base, {
        orgId: second.id,
        kind: 'endorse',
        title: 'Not allowed',
      })
    ).status,
    403,
  )
  assert.equal(
    (await call(person.cookie, 'GET', `${base}?orgId=${stranger.id}`)).status,
    403,
  )
})

test('an organisation is shown as UNFCCC-admitted only after review', async () => {
  const claims = { is_unfccc_admitted: true }
  const unreviewed = await organisation('unreviewed', {
    ...claims,
    membership_status: 'course_passed',
  })
  const reviewed = await organisation('reviewed', claims)
  const pending = await organisation('no-course', {
    ...claims,
    member_status: 'pending_course',
    hub_access_status: 'pending_course',
    membership_status: 'registered',
  })
  const offered = async (org) => {
    const { rows } = await hub.pool.query(
      'SELECT organization_name FROM hub_accounts WHERE id=$1',
      [org.id],
    )
    const search = encodeURIComponent(rows[0].organization_name)
    const picker = await call(
      member,
      'GET',
      `/api/member/ngo/organisations?search=${search}`,
    )
    const directory = await call(
      member,
      'GET',
      `/api/member/people?kind=organisations&search=${search}`,
    )
    return [picker.data.items[0], directory.data.items[0]]
  }
  for (const item of await offered(unreviewed)) {
    assert.equal(item.reviewed, false)
    assert.equal(item.isUnfcccAdmitted ?? item.unfcccAdmitted, false)
  }
  for (const item of await offered(reviewed)) {
    assert.equal(item.reviewed, true)
    assert.equal(item.isUnfcccAdmitted ?? item.unfcccAdmitted, true)
  }
  assert.deepEqual(await offered(pending), [undefined, undefined])
  assert.equal(
    (
      await call(member, 'POST', '/api/member/ngo/affiliations', {
        orgAccountId: pending.id,
      })
    ).status,
    404,
  )
})

test('membership cannot be reinstated without the course and a reason', async () => {
  const team = await account('membership-team')
  await teamRole(team, 'membership_team')
  const ended = await account('ended', {
    hub_access_status: 'suspended',
    membership_status: 'terminated',
    course_passed_at: null,
  })
  const base = `/api/member/team/membership/accounts/${ended.id}`
  // The old shortcut that skipped both checks is gone.
  const shortcut = await fetch(`${hub.origin}${base}/verify`, {
    method: 'POST',
    headers: { Cookie: team.cookie, 'Content-Type': 'application/json' },
    body: '{}',
  })
  assert.equal(shortcut.status, 404)
  const denied = await call(team.cookie, 'PATCH', `${base}/status`, {
    status: 'active',
  })
  assert.equal(denied.status, 409)
  assert.equal(denied.data.error.code, 'course_required')
})

test('staff can act on accounts and page the queue beyond 500 people', async () => {
  const team = await account('queue-team')
  await teamRole(team, 'membership_team')
  const oldest = await account('oldest', {
    created_at: '2001-01-01T00:00:00Z',
    membership_status: 'rejected',
  })
  const tag = `bulk-${randomUUID()}`
  await hub.pool.query(
    `INSERT INTO hub_accounts(email,password_hash,password_salt,name,entity_type,membership_track,country,membership_policy_version,member_status)
     SELECT $1||g||'@example.invalid','x','x',$1||' person '||g,'individual','network','Kenya','test','pending_course'
     FROM generate_series(1,505) g`,
    [tag],
  )
  try {
    const role = await call(
      admin,
      'POST',
      `/api/member/admin/accounts/${oldest.id}/role`,
      { role: 'focal_point', reason: 'Synthetic appointment' },
    )
    assert.equal(role.status, 200)
    assert.equal(role.data.account.role, 'focal_point')
    assert.equal(
      (
        await call(admin, 'POST', '/api/member/admin/accounts/not-an-id/role', {
          role: 'member',
          reason: 'Synthetic unknown id',
        })
      ).status,
      404,
    )
    const queue = (query) =>
      call(
        team.cookie,
        'GET',
        `/api/member/team/membership/overview?${new URLSearchParams(query)}`,
      ).then((result) => result.data)
    const bulk = await queue({ view: 'inactive', search: tag, page: 11 })
    assert.equal(bulk.total, 505)
    assert.equal(bulk.pages, 11)
    assert.equal(bulk.items.length, 5)
    assert.ok(bulk.counts.all > 505)
    const found = await queue({ view: 'rejected', search: oldest.email })
    assert.deepEqual(
      found.items.map((item) => item.id),
      [oldest.id],
    )
    assert.equal((await queue({ search: `${tag}%nothing_` })).total, 0)
  } finally {
    await hub.pool.query('DELETE FROM hub_accounts WHERE email LIKE $1', [
      `${tag}%`,
    ])
  }
})

test('a Contact Point is appointed in the Hub and loses everything when it ends', async () => {
  const steward = await account('steward')
  await teamRole(steward, 'membership_team')
  const elected = await account('elected')
  const renewalDueAt = new Date(Date.now() + 200 * 86400000).toISOString()
  const confirm = (cookie, person) =>
    call(cookie, 'POST', `/api/platform/members/${person.id}/membership`, {
      action: 'activate_cw',
      cohort: 'Synthetic cohort',
      renewalDueAt,
      reason: 'Synthetic onboarding evidence',
    })
  const appoint = () =>
    call(admin, 'POST', '/api/platform/assignments', {
      accountId: elected.id,
      scopeType: 'working_group',
      scopeId: 'oceans',
      role: 'contact',
      evidence: 'Synthetic election record',
      startsAt: '2026-01-01',
      endsAt: renewalDueAt,
    })
  // Before: nobody could take the first step.
  assert.equal((await appoint()).status, 409)
  assert.equal((await confirm(steward.cookie, elected)).status, 403)
  assert.equal((await confirm(admin, elected)).status, 403)
  assert.equal((await confirm(steward.cookie, steward)).status, 403)
  // An admin confirms the Membership Team member, who confirms the rest.
  assert.equal((await confirm(admin, steward)).status, 200)
  assert.equal((await confirm(steward.cookie, elected)).status, 200)
  assert.equal((await appoint()).status, 201)

  const reaches = async () => [
    (await call(elected.cookie, 'GET', '/api/member/cp/oceans/members')).status,
    (
      await call(
        elected.cookie,
        'GET',
        '/api/member/cp/oceans/contact-requests',
      )
    ).status,
  ]
  const listed = async () =>
    (
      await call(member, 'GET', '/api/member/wg/oceans/contact-points')
    ).data.items.some((item) => item.id === elected.id)
  assert.deepEqual(await reaches(), [200, 200])
  assert.equal(await listed(), true)

  const { rows } = await hub.pool.query(
    "SELECT id FROM account_assignments WHERE account_id=$1 AND scope_type='working_group'",
    [elected.id],
  )
  assert.equal(
    (
      await call(
        admin,
        'POST',
        `/api/platform/assignments/${rows[0].id}/revoke`,
        {
          reason: 'Synthetic end of term',
        },
      )
    ).status,
    200,
  )
  assert.deepEqual(await reaches(), [403, 403])
  assert.equal(await listed(), false)
  // Records ended before this fix still name the person in the group record.
  await hub.pool.query(
    "UPDATE wg_workspace_progress SET role_in_wg='contact' WHERE account_id=$1",
    [elected.id],
  )
  assert.deepEqual(await reaches(), [403, 403])
  assert.equal(await listed(), false)
})

test('a declined member stays out until a Contact Point lets them back', async () => {
  const person = await account('declined')
  const onboard = (group) =>
    call(person.cookie, 'POST', `/api/member/workspace/${group}/onboard`, {
      presentationOk: true,
      rulesOk: true,
    })
  const decide = (status) =>
    call(contact, 'POST', `/api/member/cp/finance/members/${person.id}/role`, {
      role: 'member',
      status,
    })
  const group = async () =>
    (await call(person.cookie, 'GET', '/api/groups/finance')).data
  assert.equal((await onboard('not-a-group')).status, 404)
  assert.equal((await onboard('finance')).status, 200)
  assert.equal((await group()).introductionComplete, true)
  // Asking to join again does not take an active membership away.
  const join = '/api/member/workspace/finance/join'
  assert.equal(
    (await call(person.cookie, 'POST', join, {})).data.progress.status,
    'active',
  )
  assert.equal((await decide('rejected')).status, 200)
  assert.equal((await group()).introductionComplete, false)
  assert.equal((await group()).membershipDeclined, true)
  assert.equal((await onboard('finance')).status, 403)
  assert.equal((await call(person.cookie, 'POST', join, {})).status, 403)
  assert.equal((await decide('active')).status, 200)
  assert.equal((await group()).introductionComplete, true)
})

test('an organisation request reaches YOUNGO staff and the answer comes back', async () => {
  const org = await organisation('requesting')
  const owner = await account('org-owner')
  await seat(org, owner, 'owner')
  const team = await account('request-team')
  await teamRole(team, 'membership_team')
  const base = '/api/member/ngo/requests'
  const inbox = '/api/member/staff/ngo-requests'

  assert.equal(
    (await call(owner.cookie, 'POST', base, { kind: 'nonsense', title: 'x' }))
      .status,
    400,
  )
  const sent = await call(owner.cookie, 'POST', base, {
    kind: 'badge_support',
    title: 'Badge for a named person',
    body: 'Private details',
  })
  assert.equal(sent.status, 201)
  const reminder = await call(owner.cookie, 'POST', base, {
    kind: 'deadline',
    title: 'Our own reminder',
  })
  // A request from before staff could see any: the organisation decides.
  const { rows } = await hub.pool.query(
    "INSERT INTO ngo_requests(org_account_id,kind,title) VALUES($1,'endorse','Older request') RETURNING id",
    [org.id],
  )
  const seen = async (cookie) =>
    (await call(cookie, 'GET', inbox)).data.items
      .filter((item) => item.orgAccountId === org.id)
      .map((item) => item.id)
  assert.equal((await call(member, 'GET', inbox)).status, 403)
  assert.equal((await call(contact, 'GET', inbox)).status, 403)
  assert.deepEqual(await seen(team.cookie), [sent.data.item.id])
  const send = (id) => call(owner.cookie, 'POST', `${base}/${id}/submit`, {})
  assert.equal((await send(reminder.data.item.id)).status, 404)
  assert.equal((await send(rows[0].id)).status, 200)
  assert.deepEqual(
    (await seen(admin)).sort(),
    [sent.data.item.id, rows[0].id].sort(),
  )

  const alerts = async (person) =>
    (await call(person.cookie, 'GET', '/api/member/notifications')).data.items
  const staffAlert = (await alerts(team)).find((item) =>
    item.title.startsWith('Organisation request'),
  )
  assert.ok(staffAlert)
  assert.ok(!JSON.stringify(staffAlert).includes('named person'))

  const answer = (body) =>
    call(team.cookie, 'PATCH', `${inbox}/${sent.data.item.id}`, body)
  assert.equal((await answer({ status: 'declined' })).status, 400)
  assert.equal(
    (await answer({ status: 'declined', note: 'Deadline has passed.' })).status,
    200,
  )
  const back = (await call(owner.cookie, 'GET', base)).data.items.find(
    (item) => item.id === sent.data.item.id,
  )
  assert.equal(back.status, 'declined')
  assert.equal(back.staff_note, 'Deadline has passed.')
  assert.ok(
    (await alerts(owner)).some((item) => /badge.*Declined/i.test(item.title)),
  )
  // YOUNGO's answers are not the organisation's to set.
  assert.equal(
    (
      await call(owner.cookie, 'PATCH', `${base}/${sent.data.item.id}`, {
        status: 'in_progress',
      })
    ).status,
    400,
  )
})

test('only the Membership Team sees what the UNFCCC list says', async () => {
  const team = await account('list-team')
  await teamRole(team, 'membership_team')
  const claims = { is_unfccc_admitted: true }
  const listed = await organisation('listed', {
    ...claims,
    organization_name: 'Synthetic Admitted Youth Network',
  })
  const absent = await organisation('absent', claims)
  const person = await account('list-person')
  const review = async ({ email }) =>
    (
      await call(
        team.cookie,
        'GET',
        `/api/member/team/membership/overview?search=${encodeURIComponent(email)}`,
      )
    ).data.items[0]
  const supported = (await review(listed)).unfcccCheck
  assert.equal(supported.verdict, 'claim_supported')
  assert.equal(supported.organisation.constituency, 'Youth')
  assert.equal((await review(absent)).unfcccCheck.verdict, 'claim_not_found')
  assert.equal((await review(person)).unfcccCheck, null)

  // Members and the organisation itself see no result, and the label they do
  // see still follows the registration and the team's activation.
  const own = await call(absent.cookie, 'GET', '/api/auth/me')
  const directory = await call(member, 'GET', `/api/member/people/${absent.id}`)
  assert.equal(directory.data.person.unfcccAdmitted, true)
  for (const { data } of [own, directory])
    assert.ok(!JSON.stringify(data).includes('unfcccCheck'))
})
