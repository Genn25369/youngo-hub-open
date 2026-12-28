import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const databaseUrl = process.env.TEST_DATABASE_URL

test(
  'agent keys honour revocation, password changes, scope, and the service token',
  { skip: databaseUrl ? false : 'TEST_DATABASE_URL is not set' },
  async () => {
    execFileSync(process.execPath, ['scripts/database/migrate.js'], {
      cwd: new URL('..', import.meta.url),
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'pipe',
    })
    process.env.DATABASE_URL = databaseUrl
    process.env.HUB_AGENT_GATEWAY_TOKEN = 'gateway-test-token'
    const operatorId = randomUUID()
    const contactId = randomUUID()
    const joinerId = randomUUID()
    process.env.YOUNGO_OPERATOR_ACCOUNT_IDS = operatorId

    const { hashPassword } = await import('../server/lib/password.js')
    const { getPool } = await import('../server/lib/db.js')
    const { changePassword } = await import('../server/lib/accounts.js')
    const {
      authenticateAgentKey,
      createAgentKey,
      hashAgentKey,
      listAgentKeys,
      revokeOwnAgentKey,
    } = await import('../server/lib/agentKeys.js')
    const { callAgentTool, performTool } =
      await import('../server/lib/agentGateway.js')
    const { createApp } = await import('../server/app.js')
    const pool = getPool()
    const password = await hashPassword('current-password')
    const ids = [operatorId, contactId, joinerId]

    const insertAccount = (id, name, role) =>
      pool.query(
        `INSERT INTO hub_accounts(
           id, email, password_hash, password_salt, name, entity_type,
           membership_track, country, membership_policy_version, role,
           member_status, hub_access_status, membership_status,
           constituency_work_status, course_passed_at, email_verified_at
         ) VALUES (
           $1, $2, $3, $4, $5, 'individual', 'constituency_work', 'Kenya',
           'test', $6, 'verified', 'active', 'active', 'active', now(), now()
         )`,
        [id, `${id}@example.org`, password.hash, password.salt, name, role],
      )

    try {
      await insertAccount(operatorId, 'Operator', 'admin')
      await insertAccount(contactId, 'Contact', 'wg_contact')
      await insertAccount(joinerId, 'Joiner', 'member')
      await pool.query(
        `INSERT INTO account_assignments(account_id, scope_type, scope_id, role, status)
         VALUES ($1, 'working_group', 'ace', 'contact', 'active')`,
        [contactId],
      )
      await pool.query(
        `INSERT INTO wg_workspace_progress(
           account_id, wg_slug, role_in_wg, status, presentation_ok, rules_ok
         ) VALUES ($1, 'ace', 'member', 'active', true, true)`,
        [joinerId],
      )

      const created = await createAgentKey(operatorId)
      assert.match(created.key, /^yk_live_/)
      const listed = await listAgentKeys(operatorId)
      assert.equal(listed[0].id, created.id)
      assert.equal(JSON.stringify(listed).includes(created.key), false)
      const stored = await pool.query(
        'SELECT token_hash FROM agent_keys WHERE account_id = $1',
        [operatorId],
      )
      assert.equal(stored.rows[0].token_hash, hashAgentKey(created.key))
      assert.notEqual(stored.rows[0].token_hash, created.key)

      const wrong = await callAgentTool({
        tool: 'whoami',
        secret: 'yk_live_not-a-real-key',
      }).catch((error) => error)
      assert.equal(wrong.status, 401)
      assert.equal(wrong.code, 'agent_key_invalid')

      await revokeOwnAgentKey(operatorId, listed[0].id)
      const revoked = await authenticateAgentKey(created.key)
      assert.equal(revoked.status, 'invalid')

      const expiring = await createAgentKey(operatorId)
      await pool.query(
        `UPDATE agent_keys SET expires_at = now() - interval '1 minute'
          WHERE token_hash = $1`,
        [hashAgentKey(expiring.key)],
      )
      assert.equal((await authenticateAgentKey(expiring.key)).status, 'invalid')

      const rotating = await createAgentKey(operatorId)
      await changePassword({
        accountId: operatorId,
        currentPassword: 'current-password',
        password: 'replacement-password',
        passwordConfirm: 'replacement-password',
      })
      assert.equal((await authenticateAgentKey(rotating.key)).status, 'invalid')

      const decision = {
        ok: true,
        connectorRole: 'contact_point',
        claims: [
          {
            kind: 'wg_contact',
            wgSlug: 'ace',
            wgName: 'ACE',
            status: 'active',
          },
        ],
      }
      const outside = await performTool({
        tool: 'list_wg_joiners',
        args: { wgSlug: 'adaptation' },
        auth: { keyId: randomUUID(), account: { id: contactId }, decision },
      }).catch((error) => error)
      assert.equal(outside.status, 403)

      const joiners = await performTool({
        tool: 'list_wg_joiners',
        args: { wgSlug: 'ace' },
        auth: { keyId: randomUUID(), account: { id: contactId }, decision },
      })
      const encoded = JSON.stringify(joiners)
      assert.equal(encoded.includes(`${joinerId}@example.org`), false)
      assert.equal(encoded.includes(joinerId), false)
      assert.equal(joiners.joiners[0].displayName, 'Joiner')

      const activityKey = randomUUID()
      await pool.query(
        `INSERT INTO agent_keys(
           id, account_id, token_hash, prefix, credential_epoch, expires_at
         ) VALUES ($1, $2, $3, 'yk_live_testk', 1, now() + interval '1 day')`,
        [activityKey, contactId, hashAgentKey(`yk_live_${activityKey}`)],
      )
      const args = {
        wgSlug: 'ace',
        kind: 'call',
        title: 'ACE check-in',
        idempotencyKey: `idem-${randomUUID()}`,
      }
      const first = await performTool({
        tool: 'add_wg_activity',
        args,
        auth: { keyId: activityKey, account: { id: contactId }, decision },
      })
      const second = await performTool({
        tool: 'add_wg_activity',
        args,
        auth: { keyId: activityKey, account: { id: contactId }, decision },
      })
      assert.equal(second.activity.id, first.activity.id)
      const audit = await pool.query(
        `SELECT actor_id, agent_key_id FROM governance_audit
          WHERE action = 'wg.activity_created' AND target_id = $1`,
        [first.activity.id],
      )
      assert.equal(audit.rows[0].actor_id, contactId)
      assert.equal(audit.rows[0].agent_key_id, activityKey)

      const fresh = await createAgentKey(operatorId)
      const before = await pool.query(
        'SELECT last_used_at FROM agent_keys WHERE token_hash = $1',
        [hashAgentKey(fresh.key)],
      )
      const app = createApp({ env: { NODE_ENV: 'test' } })
      const server = app.listen(0, '127.0.0.1')
      await new Promise((resolve) => server.once('listening', resolve))
      const { port } = server.address()
      const response = await fetch(
        `http://127.0.0.1:${port}/api/agent/v1/call`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Youngo-Key': fresh.key,
          },
          body: JSON.stringify({ tool: 'whoami', arguments: {} }),
        },
      )
      assert.equal(response.status, 401)
      const body = await response.json()
      assert.equal(body.error.code, 'gateway_unauthorized')
      server.close()
      const after = await pool.query(
        'SELECT last_used_at FROM agent_keys WHERE token_hash = $1',
        [hashAgentKey(fresh.key)],
      )
      assert.equal(after.rows[0].last_used_at, before.rows[0].last_used_at)
    } finally {
      await pool.query(
        `DELETE FROM agent_idempotency
          WHERE agent_key_id IN (SELECT id FROM agent_keys WHERE account_id = ANY($1::uuid[]))`,
        [ids],
      )
      await pool.query(
        'DELETE FROM agent_keys WHERE account_id = ANY($1::uuid[])',
        [ids],
      )
      await pool.query(
        'DELETE FROM governance_audit WHERE actor_id = ANY($1::uuid[])',
        [ids],
      )
      await pool.query(
        'DELETE FROM wg_activities WHERE created_by = ANY($1::uuid[])',
        [ids],
      )
      await pool.query(
        'DELETE FROM wg_workspace_progress WHERE account_id = ANY($1::uuid[])',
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
