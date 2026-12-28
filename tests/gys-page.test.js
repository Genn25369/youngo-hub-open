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
import http from 'node:http'
import { createApp } from '../server/app.js'
import { createSession } from '../server/lib/accounts.js'
import {
  currentIsStale2026,
  canManageGys,
  statementForDisplay,
  GYS_2027_PAGE,
} from '../shared/gysPage.js'
import { cohortBySlug } from '../shared/mandateJoin.js'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../data',
)
const files = [
  'hub-accounts.json',
  'hub-sessions.json',
  'governance-audit.json',
  'gys-public.json',
].map((name) => path.join(dataDir, name))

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

function backupFiles() {
  mkdirSync(dataDir, { recursive: true })
  return new Map(
    files.map((file) => [
      file,
      existsSync(file) ? readFileSync(file, 'utf8') : null,
    ]),
  )
}

function restoreFiles(backups) {
  for (const [file, content] of backups) {
    if (content == null) rmSync(file, { force: true })
    else writeFileSync(file, content)
  }
}

async function withApp(accounts, run) {
  const backups = backupFiles()
  writeFileSync(
    path.join(dataDir, 'hub-accounts.json'),
    JSON.stringify(accounts),
  )
  writeFileSync(path.join(dataDir, 'hub-sessions.json'), '[]')
  writeFileSync(path.join(dataDir, 'governance-audit.json'), '[]')
  rmSync(path.join(dataDir, 'gys-public.json'), { force: true })
  const server = createApp({ env: { NODE_ENV: 'test' } }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  try {
    await run(origin)
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
    restoreFiles(backups)
  }
}

test('admins can manage GYS without a team role; ordinary members cannot', () => {
  assert.equal(canManageGys({ role: 'admin' }, { teamRoles: [] }), true)
  assert.equal(
    canManageGys({ role: 'member' }, { teamRoles: ['gys_policy_team'] }),
    true,
  )
  assert.equal(canManageGys({ role: 'member' }, { teamRoles: [] }), false)
})

test('the Policy Team signup link does not grant the workspace role', () => {
  const policy = cohortBySlug('policy')
  assert.equal(policy.label, 'Policy Team')
  assert.doesNotMatch(JSON.stringify(policy), /gys_policy_team/)
})

test('the public GYS page is the 2027 round, with 2026 archived', async () => {
  await withApp([account('reader')], async (origin) => {
    const res = await fetch(`${origin}/api/gys`)
    assert.equal(res.status, 200)
    const gys = await res.json()
    assert.equal(gys.current.year, 2027)
    assert.equal(gys.current.targetSession, 'COP32')
    assert.equal(currentIsStale2026(gys), false)
    assert.ok(!(gys.current.inputsDeadlineAt || '').startsWith('2026-07-31'))
    assert.ok(gys.archive.some((item) => item.year === 2026))
    assert.ok(
      gys.archive.some((item) =>
        (item.links || []).some((link) => /cop31\.html/.test(link.url)),
      ),
    )
  })
})

test('Policy Team can publish the page and a process update; members cannot', async () => {
  const accounts = [
    account('gys-member', { team_roles: ['gys_policy_team'] }),
    account('plain-member'),
    account('gys-admin', { role: 'admin', team_roles: [] }),
  ]
  await withApp(accounts, async (origin) => {
    const policy = await createSession('gys-member')
    const member = await createSession('plain-member')
    const admin = await createSession('gys-admin')
    const json = { 'content-type': 'application/json' }

    const forbidden = await fetch(`${origin}/api/member/team/gys/page`, {
      method: 'PATCH',
      headers: { ...json, 'x-session-token': member.token },
      body: JSON.stringify({
        page: {
          year: 2027,
          title: 'The Global Youth Statement 2027',
          intro: 'A short introduction for the next Global Youth Statement.',
          process: [],
          priorities: [],
          archive: [],
        },
      }),
    })
    assert.equal(forbidden.status, 403)

    const overviewDenied = await fetch(
      `${origin}/api/member/team/gys/overview`,
      {
        headers: { 'x-session-token': member.token },
      },
    )
    assert.equal(overviewDenied.status, 403)

    const adminOverview = await fetch(
      `${origin}/api/member/team/gys/overview`,
      {
        headers: { 'x-session-token': admin.token },
      },
    )
    assert.equal(adminOverview.status, 200)

    const published = await fetch(`${origin}/api/member/team/gys/page`, {
      method: 'PATCH',
      headers: { ...json, 'x-session-token': policy.token },
      body: JSON.stringify({
        page: {
          year: 2027,
          edition: 'COY22',
          title: 'The Global Youth Statement 2027',
          intro:
            'Young people will shape the 2027 statement through consultations and working groups.',
          note: 'The first process update will set the input window.',
          targetSession: 'COP32',
          fullUrl: 'https://gys.youngohub.org/',
          process: [
            {
              step: 'Collection of inputs',
              body: 'Collect submissions from young people, working groups, and regional COYs.',
            },
          ],
          priorities: [
            {
              title: 'Youth inclusion',
              group: 'Participation and rights',
              body: 'Children and youth must have a meaningful say in climate policy.',
            },
          ],
          archive: [
            {
              year: 2026,
              edition: 'COY21',
              host: 'ahead of COP31, Antalya',
              links: [
                {
                  label: 'COP31 outcomes comparison',
                  url: 'https://gys.youngohub.org/cop31.html',
                },
              ],
            },
          ],
        },
      }),
    })
    assert.equal(published.status, 200, await published.text())

    const update = await fetch(`${origin}/api/member/team/gys/updates`, {
      method: 'POST',
      headers: { ...json, 'x-session-token': policy.token },
      body: JSON.stringify({
        title: '2027 round opens for planning',
        body: 'The Policy Team is setting dates for the next Global Youth Statement.',
      }),
    })
    assert.equal(update.status, 201, await update.text())

    const publicGys = await fetch(`${origin}/api/gys`).then((res) => res.json())
    assert.equal(
      publicGys.current.intro.includes('2027 statement through consultations'),
      true,
    )
    assert.equal(publicGys.priorities[0].title, 'Youth inclusion')
    assert.equal(publicGys.updates[0].title, '2027 round opens for planning')

    const audit = JSON.parse(
      readFileSync(path.join(dataDir, 'governance-audit.json'), 'utf8'),
    )
    assert.ok(audit.some((item) => item.action === 'gys.page_published'))
    assert.ok(audit.some((item) => item.action === 'gys.update_published'))
  })
})

function getWithHost(origin, path, host) {
  const url = new URL(path, origin)
  return new Promise((resolve, reject) => {
    http
      .get(
        {
          hostname: url.hostname,
          port: url.port,
          path: url.pathname,
          headers: { host },
        },
        (res) => {
          let body = ''
          res.setEncoding('utf8')
          res.on('data', (chunk) => {
            body += chunk
          })
          res.on('end', () => resolve({ status: res.statusCode, body }))
        },
      )
      .on('error', reject)
  })
}

test('a planning shell does not replace the 2026 statement', () => {
  const view = statementForDisplay({
    current: { ...GYS_2027_PAGE, status: 'planning' },
    priorities: [],
    process: GYS_2027_PAGE.process,
    archive: [],
    updates: [
      { id: '1', title: 'Planning', body: 'Not yet.', status: 'published' },
    ],
  })
  assert.equal(view.current.year, 2026)
  assert.equal(view.current.fullUrl, 'https://gys.youngohub.org/')
  assert.equal(view.current.inputsUrl, '')
  assert.equal(view.priorities.length, 5)
  assert.equal(view.updates.length, 0)
  assert.equal(
    view.archive.some((item) => item.year === 2026),
    false,
  )
})

test('published 2027 priorities stay on display', () => {
  const view = statementForDisplay({
    current: {
      title: 'The Global Youth Statement 2027',
      status: 'planning',
      year: 2027,
      inputsUrl: '',
    },
    priorities: [
      {
        title: 'Youth inclusion',
        group: 'Participation and rights',
        body: 'Children and youth must have a meaningful say in climate policy.',
      },
    ],
    process: [],
    archive: [],
    updates: [],
  })
  assert.equal(view.current.year, 2027)
  assert.equal(view.priorities[0].title, 'Youth inclusion')
})

test('gys.youngohub.org fallback keeps the 2026 statement while 2027 is only planning', async () => {
  await withApp([account('reader')], async (origin) => {
    const home = await getWithHost(origin, '/', 'gys.youngohub.org')
    assert.equal(home.status, 200)
    assert.match(home.body, /The Global Youth Statement 2026/)
    assert.match(home.body, /People. Planet. Possibilities./)
    assert.doesNotMatch(home.body, /2027 statement process is being set up/)
    assert.match(home.body, /cop31\.html/)

    const outcomes = await getWithHost(
      origin,
      '/cop31.html',
      'gys.youngohub.org',
    )
    assert.equal(outcomes.status, 200)
    assert.match(
      outcomes.body,
      /The Global Youth Statement at COP31: outcomes comparison/,
    )
    assert.match(
      outcomes.body,
      /This brief was generated with support from the Negotiations MCP/,
    )
  })
})
