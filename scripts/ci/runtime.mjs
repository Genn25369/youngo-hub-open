import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { hashPassword } from '../../server/lib/password.js'

const root = fileURLToPath(new URL('../../', import.meta.url))

function stopTestProcess(child, signal = 'SIGTERM') {
  if (!child || child.exitCode !== null) return
  if (process.platform === 'win32') {
    // Windows terminates the parent without delivering SIGTERM handlers.
    // Stop only this test launcher and its child processes.
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    })
  } else child.kill(signal)
}

// These commands provision synthetic accounts. They never accept a deployed DB,
// nor fall back to DATABASE_URL when the explicit test URL is missing.
export function testDatabaseUrl(env = process.env) {
  const raw = env.TEST_DATABASE_URL
  if (!raw)
    throw new Error(
      'TEST_DATABASE_URL must name a disposable local test database.',
    )
  const url = new URL(raw)
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    !/^\/(youngo_(ci|test|smoke|browser)(_[a-z0-9]+)?)$/.test(url.pathname) ||
    url.search ||
    url.hash
  )
    throw new Error(
      'Use a loopback PostgreSQL URL with a youngo_ci/test/smoke/browser database name.',
    )
  return raw
}

async function availablePort() {
  const socket = net.createServer()
  socket.listen(0, 'localhost')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise((resolve) => socket.close(resolve))
  return port
}

export async function startTestHub() {
  const databaseUrl = testDatabaseUrl()
  assert.ok(
    existsSync(new URL('../../dist/index.html', import.meta.url)),
    'Run npm run build first.',
  )
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 })
  let child
  try {
    // Fail before creating accounts if the disposable schema has not been migrated.
    await pool.query('SELECT id FROM agent_keys LIMIT 0')
    await pool.query(
      'SELECT recipients, revision, external_recipients FROM mail_drafts LIMIT 0',
    )
    const password = `Synthetic-${randomUUID()}!7`
    const { salt, hash } = await hashPassword(password)
    const personas = {}
    for (const name of [
      'operator',
      'reviewer',
      'member',
      'contact',
      'editor',
      'pending',
    ]) {
      const id = randomUUID()
      const email = `${name}-${id}@example.invalid`
      await pool.query(
        `INSERT INTO hub_accounts
          (id,email,password_hash,password_salt,name,entity_type,membership_track,
           country,membership_policy_version,member_status,hub_access_status,
           membership_status,constituency_work_status,email_verified_at,wg_interests)
         VALUES ($1,$2,$3,$4,$5,'individual','constituency_work','Kenya','test',
           $6,$7,$8,$9,now(),ARRAY['finance'])`,
        [
          id,
          email,
          hash,
          salt,
          `Synthetic ${name}`,
          name === 'pending' ? 'pending_course' : 'verified',
          name === 'pending' ? 'pending_course' : 'active',
          name === 'pending' ? 'registered' : 'active',
          name === 'pending' ? 'pending_onboarding' : 'active',
        ],
      )
      if (['operator', 'reviewer'].includes(name))
        await pool.query("UPDATE hub_accounts SET role='admin' WHERE id=$1", [
          id,
        ])
      if (name === 'contact')
        await pool.query(
          `INSERT INTO account_assignments(account_id,scope_type,scope_id,role,status)
           VALUES($1,'working_group','finance','contact','active')`,
          [id],
        )
      if (name === 'editor')
        await pool.query(
          `INSERT INTO account_assignments(account_id,scope_type,scope_id,role,status)
           VALUES($1,'team','content_editor','member','active')`,
          [id],
        )
      personas[name] = { id, email, password }
    }
    const eventSlug = `synthetic-ci-${randomUUID()}`
    const startsAt = new Date(Date.now() + 3_600_000).toISOString()
    const event = {
      slug: eventSlug,
      title: `Synthetic CI finance meeting ${eventSlug}`,
      type: 'wg_call',
      startsAt,
      endsAt: new Date(Date.now() + 7_200_000).toISOString(),
      description: 'Synthetic evidence for disposable integration checks.',
      wg: 'finance',
      meetingUrl: 'https://example.invalid/meeting',
      recordingUrl: '',
    }
    // Keep the synthetic publication tied to an independently reviewed revision.
    const revision = await pool.query(
      `INSERT INTO hub_content_revisions(content_type,content_key,payload,status,created_by,reviewed_by)
       VALUES('event',$1,$2,'published',$3,$4) RETURNING id`,
      [eventSlug, event, personas.editor.id, personas.operator.id],
    )
    // Publication adapters hydrate this record through the normal production path.
    await pool.query(
      `INSERT INTO hub_content_publications(content_type,content_key,payload,published_by,revision_id)
       VALUES('event',$1,$2,$3,$4)`,
      [eventSlug, event, personas.operator.id, revision.rows[0].id],
    )
    const port = await availablePort()
    const origin = `http://localhost:${port}`
    const gatewayToken = randomUUID()
    let output = ''
    let exited = false
    child = spawn(process.execPath, ['--import', 'tsx', 'server/process.js'], {
      cwd: root,
      windowsHide: true,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        DATABASE_URL: databaseUrl,
        APP_ORIGIN: origin,
        PORT: String(port),
        LOCAL_DEMO: '0',
        READ_ONLY_PREVIEW: '0',
        EMAIL_ENABLED: 'false',
        MAIL_EXTERNAL_SEND_ENABLED: 'false',
        PRINT_ADMIN_RESET_URLS: '',
        HUB_AGENT_GATEWAY_TOKEN: gatewayToken,
        YOUNGO_OPERATOR_ACCOUNT_IDS: personas.operator.id,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    child.stdout.on('data', (b) => {
      output = (output + b).slice(-4000)
    })
    child.stderr.on('data', (b) => {
      output = (output + b).slice(-4000)
    })
    child.on('exit', () => {
      exited = true
    })
    child.on('error', (error) => {
      output = error.message
      exited = true
    })
    const deadline = Date.now() + 30_000
    let ready = false
    while (!ready && Date.now() < deadline) {
      if (exited) throw new Error(`Production test server exited: ${output}`)
      try {
        const response = await fetch(`${origin}/healthz`, {
          signal: AbortSignal.timeout(1000),
        })
        ready = response.ok && (await response.json()).db === 'postgres'
      } catch {
        /* Await readiness, bounded below. */
      }
      if (!ready) await new Promise((resolve) => setTimeout(resolve, 100))
    }
    assert.ok(ready, `Production test server did not become healthy: ${output}`)
    async function request(
      path,
      { cookie, body, method = body ? 'POST' : 'GET', headers = {} } = {},
    ) {
      const response = await fetch(`${origin}${path}`, {
        method,
        headers: {
          ...(cookie ? { Cookie: cookie } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(10_000),
      })
      const data = await response.json()
      return { response, data }
    }
    async function login(name) {
      const { email, password } = personas[name]
      const { response, data } = await request('/api/auth/login', {
        body: { email, password },
      })
      assert.equal(response.status, 200, data.error?.message)
      const cookie = response.headers.get('set-cookie')
      assert.match(cookie, /HttpOnly/)
      assert.match(cookie, /SameSite=Lax/)
      assert.ok(
        data.account?.id,
        'Login must return the authenticated account.',
      )
      return cookie.split(';')[0]
    }
    async function close() {
      if (!exited) {
        const done = once(child, 'exit')
        stopTestProcess(child)
        await Promise.race([
          done,
          new Promise((resolve) => setTimeout(resolve, 3000)),
        ])
        if (!exited) stopTestProcess(child, 'SIGKILL')
      }
      // Suites share one database. The weekly digest lists the next eight
      // events, so meetings left behind would push out a later suite's own.
      try {
        await pool.query(
          "DELETE FROM hub_content_publications WHERE content_type='event' AND content_key=$1",
          [eventSlug],
        )
      } finally {
        await pool.end()
      }
    }
    return {
      pool,
      personas,
      origin,
      gatewayToken,
      event,
      request,
      login,
      close,
    }
  } catch (error) {
    stopTestProcess(child)
    await pool.end()
    throw error
  }
}
