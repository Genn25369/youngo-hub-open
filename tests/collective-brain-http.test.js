import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

const databaseUrl = process.env.TEST_DATABASE_URL
const routeUrl = new URL(
  '../server/routes/member/collective.js',
  import.meta.url,
)

const routePaths = [
  '/collective/:wg/briefing',
  '/collective/:wg/candidates',
  '/collective/:wg/updates',
  '/collective/:wg/sources',
  '/collective/:wg/sources/:sourceId/versions',
  '/collective/:wg/candidates',
  '/collective/candidates/:id/review',
  '/collective/candidates/:id/apply',
  '/collective/:wg/grants',
  '/collective/grants/:id/revoke',
  '/collective/grants/:id/ingest',
]

test('collective member routes expose the seven review paths only', async () => {
  const source = await readFile(routeUrl, 'utf8')
  for (const path of routePaths) assert.equal(source.includes(path), true, path)
  assert.equal(source.includes('save_research_note'), false)
  assert.equal(source.includes('mode=apply'), false)
})

function pickId(body, keys) {
  if (!body || typeof body !== 'object') return null
  for (const key of keys) {
    if (typeof body[key] === 'string' && body[key]) return body[key]
  }
  for (const wrapper of [
    'source',
    'version',
    'candidate',
    'update',
    'data',
    'result',
  ]) {
    const nested = body[wrapper]
    if (nested && typeof nested === 'object') {
      const found = pickId(nested, keys)
      if (found) return found
    }
  }
  return null
}

test(
  'two ACE contacts review one collective claim and a finance contact cannot propose it',
  { skip: databaseUrl ? false : 'TEST_DATABASE_URL is not set' },
  async () => {
    execFileSync(process.execPath, ['scripts/database/migrate.js'], {
      cwd: new URL('..', import.meta.url),
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'pipe',
    })
    process.env.DATABASE_URL = databaseUrl

    const { hashPassword } = await import('../server/lib/password.js')
    const { getPool } = await import('../server/lib/db.js')
    const { createSession } = await import('../server/lib/accounts.js')
    const { createApp } = await import('../server/app.js')
    const { SESSION_COOKIE } = await import('../server/lib/security.js')
    const pool = getPool()
    const password = await hashPassword('current-password')
    const proposerId = randomUUID()
    const reviewerId = randomUUID()
    const financeId = randomUUID()
    const ids = [proposerId, reviewerId, financeId]
    const claimText =
      'ACE members share one briefing line on participation in this reporting period.'

    const insertAccount = (id, name) =>
      pool.query(
        `INSERT INTO hub_accounts(
           id, email, password_hash, password_salt, name, entity_type,
           membership_track, country, membership_policy_version, role,
           member_status, hub_access_status, membership_status,
           constituency_work_status, course_passed_at, email_verified_at
         ) VALUES (
           $1, $2, $3, $4, $5, 'individual', 'constituency_work', 'Kenya',
           'test', 'member', 'verified', 'active', 'active', 'active', now(), now()
         )`,
        [id, `${id}@example.org`, password.hash, password.salt, name],
      )

    let server
    try {
      await insertAccount(proposerId, 'Ace Proposer')
      await insertAccount(reviewerId, 'Ace Reviewer')
      await insertAccount(financeId, 'Finance Contact')
      await pool.query(
        `INSERT INTO account_assignments(account_id, scope_type, scope_id, role, status)
         VALUES ($1, 'working_group', 'ace', 'contact', 'active'),
                ($2, 'working_group', 'ace', 'contact', 'active'),
                ($3, 'working_group', 'finance', 'contact', 'active')`,
        ids,
      )
      const proposer = await createSession(proposerId)
      const reviewer = await createSession(reviewerId)
      const finance = await createSession(financeId)
      server = createApp({ env: { NODE_ENV: 'test' } }).listen(0, '127.0.0.1')
      await new Promise((resolve) => server.once('listening', resolve))
      const origin = `http://127.0.0.1:${server.address().port}`

      async function api(token, method, path, body) {
        const response = await fetch(`${origin}/api/member${path}`, {
          method,
          headers: {
            cookie: `${SESSION_COOKIE}=${token}`,
            ...(body === undefined
              ? {}
              : { 'content-type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        })
        const text = await response.text()
        let parsed = null
        if (text) {
          try {
            parsed = JSON.parse(text)
          } catch {
            parsed = { raw: text }
          }
        }
        return { status: response.status, body: parsed }
      }

      const source = await api(
        proposer.token,
        'POST',
        '/collective/ace/sources',
        {
          title: 'ACE participation note',
          audience: 'public',
        },
      )
      assert.equal(source.status, 201, JSON.stringify(source.body))
      const sourceId = pickId(source.body, ['sourceId', 'id'])
      assert.ok(sourceId, JSON.stringify(source.body))

      const version = await api(
        proposer.token,
        'POST',
        `/collective/ace/sources/${sourceId}/versions`,
        {
          title: 'ACE participation note',
          body: claimText,
          passages: [{ locator: 'line 1', excerpt: claimText }],
        },
      )
      assert.equal(version.status, 201, JSON.stringify(version.body))
      const passageId = version.body?.passages?.[0]?.id
      assert.ok(passageId, JSON.stringify(version.body))

      const candidateBody = {
        baseVersionId: null,
        reportingPeriod: '2026-09',
        claims: [
          {
            field: 'progress',
            text: claimText,
            passageId,
            caveat: 'Reported in the submitted note.',
          },
        ],
        workItems: [
          {
            title: 'Read the shared line in the next ACE call',
            passageId,
          },
        ],
        idempotencyKey: `idem-${randomUUID()}`,
      }
      const candidate = await api(
        proposer.token,
        'POST',
        '/collective/ace/candidates',
        candidateBody,
      )
      assert.equal(candidate.status, 201, JSON.stringify(candidate.body))
      const candidateId = pickId(candidate.body, ['candidateId', 'id'])
      assert.ok(candidateId, JSON.stringify(candidate.body))

      const queued = await api(
        reviewer.token,
        'GET',
        '/collective/ace/candidates',
      )
      assert.equal(queued.status, 200, JSON.stringify(queued.body))
      const queuedRow = queued.body.candidates.find(
        (item) => item.id === candidateId,
      )
      assert.equal(queuedRow.state, 'proposed')
      assert.equal(queuedRow.canReview, true)
      assert.equal(queuedRow.claims[0].text, claimText)
      const ownQueue = await api(
        proposer.token,
        'GET',
        '/collective/ace/candidates',
      )
      const ownRow = ownQueue.body.candidates.find(
        (item) => item.id === candidateId,
      )
      assert.equal(ownRow.ownProposal, true)
      assert.equal(ownRow.canReview, false)

      const selfReview = await api(
        proposer.token,
        'POST',
        `/collective/candidates/${candidateId}/review`,
        { decision: 'accept' },
      )
      assert.equal(selfReview.status, 403, JSON.stringify(selfReview.body))

      const accepted = await api(
        reviewer.token,
        'POST',
        `/collective/candidates/${candidateId}/review`,
        { decision: 'accept' },
      )
      assert.equal(accepted.status, 200, JSON.stringify(accepted.body))

      const proposerApply = await api(
        proposer.token,
        'POST',
        `/collective/candidates/${candidateId}/apply`,
      )
      assert.equal(
        proposerApply.status,
        403,
        JSON.stringify(proposerApply.body),
      )

      const applied = await api(
        reviewer.token,
        'POST',
        `/collective/candidates/${candidateId}/apply`,
      )
      assert.equal(applied.status, 200, JSON.stringify(applied.body))

      const proposerBriefing = await api(
        proposer.token,
        'GET',
        '/collective/ace/briefing',
      )
      const reviewerBriefing = await api(
        reviewer.token,
        'GET',
        '/collective/ace/briefing',
      )
      assert.equal(
        proposerBriefing.status,
        200,
        JSON.stringify(proposerBriefing.body),
      )
      assert.equal(
        reviewerBriefing.status,
        200,
        JSON.stringify(reviewerBriefing.body),
      )
      assert.equal(
        JSON.stringify(proposerBriefing.body).includes(claimText),
        true,
        JSON.stringify(proposerBriefing.body),
      )
      assert.equal(
        JSON.stringify(reviewerBriefing.body).includes(claimText),
        true,
        JSON.stringify(reviewerBriefing.body),
      )

      const outside = await api(
        finance.token,
        'POST',
        '/collective/ace/candidates',
        { ...candidateBody, idempotencyKey: `idem-${randomUUID()}` },
      )
      assert.equal(outside.status, 403, JSON.stringify(outside.body))
    } finally {
      if (server) {
        await new Promise((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        )
      }
      await pool.query(
        'DELETE FROM governance_audit WHERE actor_id = ANY($1::uuid[])',
        [ids],
      )
      await pool.query(
        'DELETE FROM account_assignments WHERE account_id = ANY($1::uuid[])',
        [ids],
      )
      await pool.query(
        'DELETE FROM hub_sessions WHERE account_id = ANY($1::uuid[])',
        [ids],
      )
      await pool.query('DELETE FROM hub_accounts WHERE id = ANY($1::uuid[])', [
        ids,
      ])
    }
  },
)
