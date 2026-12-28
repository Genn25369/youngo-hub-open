import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createApp } from '../server/app.js'
import { createSession } from '../server/lib/accounts.js'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../data',
)
const file = (name) => path.join(dataDir, name)
const FILES = ['hub-accounts.json', 'hub-sessions.json', 'wg-progress.json']

const account = {
  id: 'intro-member',
  email: 'intro-member@example.org',
  password_hash: 'hash',
  password_salt: 'salt',
  name: 'Intro member',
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
}

test('a group says the introduction is complete only when the member finished it', async () => {
  mkdirSync(dataDir, { recursive: true })
  const backups = FILES.map((name) => [
    file(name),
    existsSync(file(name)) ? readFileSync(file(name), 'utf8') : null,
  ])
  writeFileSync(file('hub-accounts.json'), JSON.stringify([account]))
  writeFileSync(file('hub-sessions.json'), '[]')
  writeFileSync(
    file('wg-progress.json'),
    JSON.stringify([
      {
        account_id: account.id,
        wg_slug: 'cwp',
        presentation_ok: true,
        rules_ok: true,
      },
      {
        account_id: account.id,
        wg_slug: 'energy',
        presentation_ok: true,
        rules_ok: false,
      },
    ]),
  )
  const server = createApp({ env: { NODE_ENV: 'test' } }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    const { token } = await createSession(account.id)
    const complete = async (slug, headers = { 'x-session-token': token }) => {
      const res = await fetch(
        `http://127.0.0.1:${server.address().port}/api/groups/${slug}`,
        { headers },
      )
      assert.equal(res.status, 200)
      return (await res.json()).introductionComplete
    }
    // CWP has no member-only links, which used to read as still locked.
    assert.equal(await complete('cwp'), true)
    // Mitigation has only open links, which used to read as unlocked.
    assert.equal(await complete('mitigation'), false)
    // Half of the introduction is not enough.
    assert.equal(await complete('energy'), false)
    assert.equal(await complete('cwp', {}), false)
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
    for (const [name, content] of backups) {
      if (content == null) rmSync(name, { force: true })
      else writeFileSync(name, content)
    }
  }
})
