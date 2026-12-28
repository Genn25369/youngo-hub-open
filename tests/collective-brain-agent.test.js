import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { classifyTool, toolsFor } from '../server/lib/agentGateway.js'

const databaseUrl = process.env.TEST_DATABASE_URL

const activeDecision = {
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

test('an active working-group claim receives the collective brain tools', () => {
  const names = toolsFor(activeDecision)
  assert.equal(names.includes('get_wg_briefing'), true)
  assert.equal(names.includes('list_wg_updates'), true)
  assert.equal(names.includes('propose_wg_update'), true)
  const pending = toolsFor({
    ok: true,
    connectorRole: 'contact_point',
    claims: [
      {
        kind: 'wg_contact',
        wgSlug: 'ace',
        status: 'pending_email',
      },
    ],
  })
  assert.equal(pending.includes('get_wg_briefing'), false)
  assert.equal(pending.includes('propose_wg_update'), false)
})

test('whoami-only keys cannot read a briefing and unknown tools stay unknown', () => {
  assert.equal(classifyTool('get_wg_briefing', ['whoami']), 'forbidden')
  assert.equal(classifyTool('approve_wg_update', ['whoami']), 'unknown')
  assert.equal(classifyTool('not_a_connector_tool', ['whoami']), 'unknown')
})

test('youngo MCP schema offers proposals and not review or apply', async () => {
  const source = await readFile(
    new URL('../mcp-youngo/server.mjs', import.meta.url),
    'utf8',
  )
  assert.match(source, /get_wg_briefing/)
  assert.match(source, /list_wg_updates/)
  assert.match(source, /propose_wg_update/)
  assert.equal(source.includes('review_wg'), false)
  assert.equal(source.includes('apply_wg'), false)
})

test(
  'a contact proposes a cited update and cannot approve or apply it',
  { skip: databaseUrl ? false : 'TEST_DATABASE_URL is not set' },
  async () => {
    execFileSync(process.execPath, ['scripts/database/migrate.js'], {
      cwd: new URL('..', import.meta.url),
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'pipe',
    })
    process.env.DATABASE_URL = databaseUrl
    const contactId = randomUUID()
    const { hashPassword } = await import('../server/lib/password.js')
    const { getPool } = await import('../server/lib/db.js')
    const { hashAgentKey } = await import('../server/lib/agentKeys.js')
    const { performTool } = await import('../server/lib/agentGateway.js')
    const { addSourceVersion, registerSource } =
      await import('../server/lib/collectiveBrain.js')
    const pool = getPool()
    const password = await hashPassword('current-password')
    const keyId = randomUUID()

    try {
      await pool.query(
        `INSERT INTO hub_accounts(
           id, email, password_hash, password_salt, name, entity_type,
           membership_track, country, membership_policy_version, role,
           member_status, hub_access_status, membership_status,
           constituency_work_status, course_passed_at, email_verified_at
         ) VALUES (
           $1, $2, $3, $4, 'Contact', 'individual', 'constituency_work', 'Kenya',
           'test', 'wg_contact', 'verified', 'active', 'active', 'active', now(), now()
         )`,
        [contactId, `${contactId}@example.org`, password.hash, password.salt],
      )
      await pool.query(
        `INSERT INTO account_assignments(account_id, scope_type, scope_id, role, status)
         VALUES ($1, 'working_group', 'ace', 'contact', 'active')`,
        [contactId],
      )
      await pool.query(
        `INSERT INTO agent_keys(
           id, account_id, token_hash, prefix, credential_epoch, expires_at
         ) VALUES ($1, $2, $3, 'yk_live_testk', 1, now() + interval '1 day')`,
        [keyId, contactId, hashAgentKey(`yk_live_${keyId}`)],
      )

      const auth = {
        keyId,
        account: { id: contactId, name: 'Contact' },
        decision: activeDecision,
      }
      const claimText = 'ACE held a coordination call.'
      const source = await registerSource({
        wgSlug: 'ace',
        title: 'ACE coordination note',
        audience: 'public',
        ownerAccountId: contactId,
      })
      const version = await addSourceVersion({
        sourceId: source.sourceId,
        wgSlug: 'ace',
        title: 'ACE coordination note',
        body: claimText,
        passages: [{ locator: 'ACE notes 2026-10-01', excerpt: claimText }],
        actorAccountId: contactId,
      })
      await performTool({
        tool: 'propose_wg_update',
        args: {
          wgSlug: 'ace',
          reportingPeriod: '2026-10',
          claims: [
            {
              field: 'progress',
              text: claimText,
              passageId: version.passages[0].id,
              caveat: 'Reported activity. Not an endorsed position.',
            },
          ],
          idempotencyKey: `idem-${randomUUID()}`,
        },
        auth,
      })
      const stored = await pool.query(
        `SELECT state FROM collective_candidates
          WHERE wg_slug = 'ace'
          ORDER BY created_at DESC
          LIMIT 1`,
      )
      assert.equal(stored.rows[0].state, 'proposed')

      const approved = await performTool({
        tool: 'approve_wg_update',
        args: { wgSlug: 'ace' },
        auth,
      }).catch((error) => error)
      assert.equal(approved.status, 404)
      assert.equal(approved.code, 'unknown_tool')
      const after = await pool.query(
        `SELECT state FROM collective_candidates
          WHERE wg_slug = 'ace'
          ORDER BY created_at DESC
          LIMIT 1`,
      )
      assert.equal(after.rows[0].state, 'proposed')
    } finally {
      await pool.query(
        `DELETE FROM collective_candidates WHERE wg_slug = 'ace'`,
      )
      await pool.query(
        `DELETE FROM agent_idempotency
          WHERE agent_key_id IN (SELECT id FROM agent_keys WHERE account_id = $1)`,
        [contactId],
      )
      await pool.query('DELETE FROM agent_keys WHERE account_id = $1', [
        contactId,
      ])
      await pool.query('DELETE FROM governance_audit WHERE actor_id = $1', [
        contactId,
      ])
      await pool.query(
        'DELETE FROM account_assignments WHERE account_id = $1',
        [contactId],
      )
      await pool.query('DELETE FROM hub_sessions WHERE account_id = $1', [
        contactId,
      ])
      await pool.query('DELETE FROM hub_accounts WHERE id = $1', [contactId])
    }
  },
)
