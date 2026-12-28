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
import webPush from '../server/lib/webPush.js'
import { coyProgramme } from '../shared/coyProgramme.js'

const keys = webPush.generateVAPIDKeys()
process.env.VAPID_PUBLIC_KEY = keys.publicKey
process.env.VAPID_PRIVATE_KEY = keys.privateKey
process.env.VAPID_SUBJECT = 'mailto:test@example.org'

const { createApp } = await import('../server/app.js')
const { createSession } = await import('../server/lib/accounts.js')

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../data',
)
const accountsPath = path.join(dataDir, 'hub-accounts.json')
const sessionsPath = path.join(dataDir, 'hub-sessions.json')
const noticesPath = path.join(dataDir, 'coy-notices.json')
const allowlistPath = path.join(dataDir, 'coy-participant-allowlist.json')
const progressPath = path.join(dataDir, 'wg-progress.json')
const subscriptionsPath = path.join(dataDir, 'push-subscriptions.json')
const preferencesPath = path.join(dataDir, 'notification-preferences.json')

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
    email_verified_at: '2026-01-01T00:00:00.000Z',
    role: 'member',
    team_roles: [],
    wg_interests: [],
    course_passed_at: '2026-01-01T00:00:00.000Z',
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

async function withServer(t, run) {
  t.mock.method(webPush, 'sendNotification', async () => ({ statusCode: 201 }))
  const files = [
    accountsPath,
    sessionsPath,
    noticesPath,
    allowlistPath,
    subscriptionsPath,
    preferencesPath,
    progressPath,
  ]
  const backups = new Map(
    files.map((file) => [
      file,
      existsSync(file) ? readFileSync(file, 'utf8') : null,
    ]),
  )
  mkdirSync(dataDir, { recursive: true })
  writeFileSync(
    accountsPath,
    JSON.stringify([
      account('coy-member'),
      account('coy-organizer', {
        role: 'wg_contact',
        wg_interests: ['coy'],
      }),
      account('other-member', { wg_interests: ['finance'] }),
    ]),
  )
  writeFileSync(sessionsPath, '[]')
  writeFileSync(noticesPath, '[]')
  writeFileSync(allowlistPath, '[]')
  writeFileSync(subscriptionsPath, '[]')
  writeFileSync(preferencesPath, '[]')
  // Fixture-mode WG Contact Point scope comes from active progress rows.
  writeFileSync(
    progressPath,
    JSON.stringify([
      {
        account_id: 'coy-organizer',
        wg_slug: 'coy',
        status: 'active',
        role_in_wg: 'contact',
        presentation_ok: true,
        rules_ok: true,
      },
    ]),
  )

  const member = await createSession('coy-member')
  const organizer = await createSession('coy-organizer')
  const other = await createSession('other-member')
  const server = createApp({ env: {} }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`

  t.after(async () => {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
    for (const [file, content] of backups) {
      if (content == null) rmSync(file, { force: true })
      else writeFileSync(file, content)
    }
  })

  const call = (pathname, { token, method = 'GET', body, headers = {} } = {}) =>
    fetch(`${origin}${pathname}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { 'x-session-token': token } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })

  await run({
    call,
    member: member.token,
    organizer: organizer.token,
    other: other.token,
  })
}

test('COY21 programme placeholder covers the three Antalya days', () => {
  const programme = coyProgramme()
  assert.equal(programme.status, 'placeholder')
  assert.equal(programme.days.length, 3)
  assert.equal(programme.days[0].date, '2026-11-05')
  assert.ok(programme.days.every((day) => day.sessions.length >= 3))
})

test('COY organizers allowlist participants before announcing', async (t) => {
  await withServer(t, async ({ call, organizer, other, member }) => {
    const forbidden = await call('/api/member/coy/participants', {
      token: other,
      method: 'POST',
      body: { emails: 'coy-member@example.org' },
    })
    assert.equal(forbidden.status, 403)

    const emptySend = await call('/api/member/coy/announce', {
      token: organizer,
      method: 'POST',
      body: {
        title: 'Room change',
        message: 'Plenary moves to Hall B.',
        reason: 'COY21 live update',
        channels: ['hub'],
      },
    })
    assert.equal(emptySend.status, 400)
    assert.equal((await emptySend.json()).error.code, 'empty_allowlist')

    const added = await call('/api/member/coy/participants', {
      token: organizer,
      method: 'POST',
      body: { emails: 'coy-member@example.org\nmissing@example.org' },
    })
    assert.equal(added.status, 201)
    const addedBody = await added.json()
    assert.equal(addedBody.added.length, 1)
    assert.deepEqual(addedBody.missing, ['missing@example.org'])

    const listed = await call('/api/member/coy/participants', {
      token: organizer,
    })
    assert.equal(listed.status, 200)
    assert.equal((await listed.json()).items.length, 1)

    const created = await call('/api/member/coy/announce', {
      token: organizer,
      method: 'POST',
      headers: { 'x-idempotency-key': 'coy-notice-1' },
      body: {
        title: 'Room change',
        message: 'Plenary moves to Hall B.',
        reason: 'COY21 live update',
        channels: ['hub'],
      },
    })
    assert.equal(created.status, 202)
    assert.equal((await created.json()).notice.title, 'Room change')

    const forParticipant = await call('/api/member/coy/notices', {
      token: member,
    })
    assert.equal(forParticipant.status, 200)
    const participantNotices = await forParticipant.json()
    assert.equal(participantNotices.allowlisted, true)
    assert.equal(participantNotices.items[0].title, 'Room change')

    const forOutsider = await call('/api/member/coy/notices', {
      token: other,
    })
    assert.equal(forOutsider.status, 200)
    const outsiderNotices = await forOutsider.json()
    assert.equal(outsiderNotices.allowlisted, false)
    assert.equal(outsiderNotices.items.length, 0)

    const removed = await call('/api/member/coy/participants/coy-member', {
      token: organizer,
      method: 'DELETE',
    })
    assert.equal(removed.status, 200)
  })
})
