import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import pg from 'pg'
import { testDatabaseUrl } from '../scripts/ci/runtime.mjs'
import { runAuthorityOperation } from '../server/modules/authority/operations.ts'
import { getTechnicalAccessProfile } from '../server/lib/access.js'
import { authorityShadowReport } from '../scripts/admin/authority-shadow.mjs'
import { createAuthorityReviewPacket } from '../server/modules/authority/review.ts'
import { parseAuthorityOperationArgs } from '../scripts/admin/authority-operations.mjs'

test('offline command rejects duplicate selectors and stays disabled without explicit configuration', () => {
  assert.deepEqual(
    parseAuthorityOperationArgs(['--input', 'in.json', '--output', 'out.json']),
    { input: 'in.json', output: 'out.json' },
  )
  for (const args of [
    [],
    ['--input', 'a'],
    ['--input', 'a', '--input', 'b', '--output', 'c'],
    ['--all'],
    ['--input', 'a', '--output', 'b', '--role', 'admin'],
  ])
    assert.throws(() => parseAuthorityOperationArgs(args))
  const result = spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      'scripts/admin/authority-operations.mjs',
      '--input',
      'absent.json',
      '--output',
      'absent-output.json',
    ],
    {
      env: {
        ...process.env,
        ENABLE_AUTHORITY_OPERATIONS: 'false',
        AUTHORITY_OPERATOR_TOKEN: 'synthetic-secret',
        AUTHORITY_OPERATIONS_DATABASE_URL: '',
      },
      encoding: 'utf8',
      windowsHide: true,
    },
  )
  assert.equal(result.status, 1)
  assert.equal(result.stdout, '')
  assert.equal(result.stderr.includes('synthetic-secret'), false)
})

test('authority operations require explicit offline configuration and reject spoofed mutation fields', async () => {
  await assert.rejects(runAuthorityOperation(null, {}, {}), /PostgreSQL/)
  await assert.rejects(
    runAuthorityOperation(
      {
        connect() {
          throw new Error('must not connect')
        },
      },
      { token: 'browser-session', instanceId: 'x' },
      {
        action: 'apply_recovery',
        targetAccountId: randomUUID(),
        planId: 'a'.repeat(64),
        idempotencyKey: 'x',
        role: 'admin',
      },
    ),
    /Unsupported|credential/,
  )
})

test('recovery decisions require exact strings before any database access', async () => {
  for (const decision of [
    ['reject'],
    ['approve'],
    [['reject']],
    null,
    true,
    1,
    {},
    'REJECT',
    ' reject ',
  ])
    await assert.rejects(
      runAuthorityOperation(
        {
          connect() {
            throw new Error('must not connect')
          },
        },
        { token: 'unused', instanceId: 'synthetic' },
        {
          action: 'review_recovery',
          targetAccountId: randomUUID(),
          idempotencyKey: randomUUID(),
          planId: 'a'.repeat(64),
          decision,
        },
      ),
      /Explicit recovery review decision/,
    )
})

test(
  'PostgreSQL verified review and technical recovery enforce independent, exact, atomic application',
  { skip: !process.env.TEST_DATABASE_URL && 'TEST_DATABASE_URL is not set' },
  async (t) => {
    const pool = new pg.Pool({ connectionString: testDatabaseUrl(), max: 6 })
    const instanceId = `synthetic-${randomUUID()}`
    const accounts = Array.from({ length: 5 }, () => randomUUID())
    const [operator, reviewer, applier, target, outsider] = accounts
    const actors = {}
    const trigger = `authority_audit_${randomUUID().replaceAll('-', '')}`
    t.after(async () => {
      await pool.query(`DROP TRIGGER IF EXISTS ${trigger} ON governance_audit`)
      await pool.query(`DROP FUNCTION IF EXISTS ${trigger}()`)
      await pool.query(
        'DELETE FROM authority_operation_replays WHERE instance_id=$1',
        [instanceId],
      )
      await pool.query(
        'DELETE FROM authority_verified_reviews WHERE instance_id=$1',
        [instanceId],
      )
      await pool.query(
        'DELETE FROM authority_recovery_plans WHERE instance_id=$1',
        [instanceId],
      )
      await pool.query('DELETE FROM authority_incidents WHERE instance_id=$1', [
        instanceId,
      ])
      await pool.query(
        'DELETE FROM authority_technical_grants WHERE instance_id=$1',
        [instanceId],
      )
      await pool.query(
        'DELETE FROM authority_operation_grants WHERE instance_id=$1',
        [instanceId],
      )
      await pool.query(
        'DELETE FROM authority_operator_credentials WHERE account_id=ANY($1::uuid[])',
        [accounts],
      )
      await pool.query(
        'DELETE FROM governance_audit WHERE actor_id=ANY($1::uuid[])',
        [accounts],
      )
      await pool.query('DELETE FROM hub_accounts WHERE id=ANY($1::uuid[])', [
        accounts,
      ])
      await pool.end()
    })
    for (const id of accounts) {
      await pool.query(
        `INSERT INTO hub_accounts(id,email,password_hash,password_salt,name,entity_type,membership_track,country,membership_policy_version,member_status,hub_access_status,membership_status,constituency_work_status,email_verified_at,role) VALUES($1,$2,'unused','unused','Synthetic authority actor','individual','constituency_work','Kenya','synthetic','verified','active','active','active',now(),'admin')`,
        [id, `${id}@example.invalid`],
      )
      const token = `authority_${randomBytes(32).toString('hex')}`
      const {
        rows: [credential],
      } = await pool.query(
        `INSERT INTO authority_operator_credentials(account_id,token_hash,expires_at,evidence_reference) VALUES($1,$2,now()+interval '1 day','synthetic-human-verification') RETURNING id`,
        [id, createHash('sha256').update(token).digest('hex')],
      )
      actors[id] = { token, instanceId, credentialId: credential.id }
    }
    const authorize = async (id, capability, subject = target) => {
      const {
        rows: [grant],
      } = await pool.query(
        `INSERT INTO authority_operation_grants(credential_id,instance_id,target_account_id,capability,starts_at,expires_at,evidence_reference) VALUES($1,$2,$3,$4,now()-interval '1 minute',now()+interval '1 day','synthetic-authority-decision') RETURNING id`,
        [actors[id].credentialId, instanceId, subject, capability],
      )
      return grant.id
    }
    await authorize(operator, 'recovery.propose')
    const reviewGrant = await authorize(reviewer, 'recovery.review')
    await authorize(reviewer, 'authority.review')
    await authorize(applier, 'recovery.apply')
    await authorize(operator, 'recovery.inspect')
    const invoke = (id, input) =>
      runAuthorityOperation(pool, actors[id], {
        targetAccountId: target,
        idempotencyKey: randomUUID(),
        ...input,
      })
    const fixture = async (
      idempotencyKey = randomUUID(),
      grantSeconds = 3600,
    ) => {
      const {
        rows: [incident],
      } = await pool.query(
        `INSERT INTO authority_incidents(instance_id,target_account_id,opened_by,incident_reference) VALUES($1,$2,$3,'synthetic-lockout') RETURNING id`,
        [instanceId, target, actors[operator].credentialId],
      )
      const {
        rows: [grant],
      } = await pool.query(
        `INSERT INTO authority_technical_grants(instance_id,target_account_id,state,expires_at,capabilities) VALUES($1,$2,'locked',clock_timestamp()+make_interval(secs=>$3),ARRAY['technical.access.repair','technical.audit.inspect']) RETURNING id,version`,
        [instanceId, target, grantSeconds],
      )
      const input = {
        action: 'propose_recovery',
        grantId: grant.id,
        expectedVersion: grant.version,
        incidentId: incident.id,
        idempotencyKey,
      }
      const proposed = await invoke(operator, input)
      return { grant, incident, input, proposed, planId: proposed.plan.planId }
    }
    const approve = (f, id = reviewer) =>
      invoke(id, {
        action: 'review_recovery',
        planId: f.planId,
        decision: 'approve',
      })
    const apply = (f, input = {}) =>
      invoke(applier, { action: 'apply_recovery', planId: f.planId, ...input })

    await t.test(
      'explicit human grant verifies a fresh review; admin, self-review and changed packets fail',
      async () => {
        const report = await authorityShadowReport(pool, { account: target })
        const packet = createAuthorityReviewPacket(report.accounts[0])
        const review = {
          ...packet.reviewTemplate,
          reviewerReference: reviewer,
          decisions: packet.items.map((item) => ({
            itemId: item.id,
            decision: ['coverage', 'blocker'].includes(item.kind)
              ? 'acknowledged_unresolved'
              : 'needs_evidence',
            rationale: 'Synthetic independent review',
            evidenceReferences: ['synthetic-policy-reference'],
          })),
        }
        const result = await invoke(reviewer, {
          action: 'record_authority_review',
          review,
        })
        assert.equal(result.authorizationVerified, true)
        assert.equal(result.cutoverSupported, false)
        const assessInput = {
          action: 'assess_authority_review',
          reviewId: result.reviewId,
          idempotencyKey: randomUUID(),
        }
        assert.equal(
          (await invoke(reviewer, assessInput)).authorizationVerified,
          true,
        )
        await assert.rejects(
          pool.query(
            'UPDATE authority_verified_reviews SET review_record=$2 WHERE id=$1',
            [result.reviewId, {}],
          ),
          /immutable/,
        )
        await assert.rejects(
          invoke(outsider, { action: 'record_authority_review', review }),
          /authorized/,
        )
        await authorize(target, 'authority.review')
        await assert.rejects(
          invoke(target, {
            action: 'record_authority_review',
            review: { ...review, reviewerReference: target },
          }),
          /independent/,
        )
        await assert.rejects(
          invoke(target, {
            action: 'record_authority_review',
            targetAccountId: target.toUpperCase(),
            review: { ...review, reviewerReference: target },
          }),
          /independent/,
        )
        await assert.rejects(
          invoke(reviewer, {
            action: 'record_authority_review',
            review: { ...review, reviewerReference: operator },
          }),
          /reviewer/,
        )
        await pool.query(
          "UPDATE hub_accounts SET membership_status='renewal_due' WHERE id=$1",
          [target],
        )
        assert.equal((await invoke(reviewer, assessInput)).status, 'stale')
        await assert.rejects(
          invoke(reviewer, { action: 'record_authority_review', review }),
          /fresh/,
        )
        await pool.query(
          "UPDATE hub_accounts SET membership_status='active' WHERE id=$1",
          [target],
        )
        await authorize(operator, 'authority.review')
        await pool.query(
          "UPDATE authority_operation_grants SET state='revoked' WHERE credential_id=$1 AND capability='authority.review'",
          [actors[reviewer].credentialId],
        )
        assert.equal(
          (await invoke(operator, assessInput)).authorizationVerified,
          false,
        )
        await pool.query(
          "UPDATE authority_operation_grants SET state='active' WHERE credential_id=$1 AND capability='authority.review'",
          [actors[reviewer].credentialId],
        )
        assert.equal(
          (await invoke(operator, assessInput)).authorizationVerified,
          false,
        )
      },
    )
    await t.test(
      'review requires independence and approved exact plan; replay cannot extend access',
      async () => {
        const f = await fixture()
        await assert.rejects(apply(f), /approved/)
        await authorize(operator, 'recovery.review')
        await assert.rejects(approve(f, operator), /independent/)
        await authorize(target, 'recovery.review')
        await assert.rejects(approve(f, target), /independent/)
        for (const decision of [['reject'], ['approve']])
          await assert.rejects(
            invoke(reviewer, {
              action: 'review_recovery',
              planId: f.planId,
              decision,
            }),
            /Explicit recovery review decision/,
          )
        assert.equal(
          (
            await pool.query(
              'SELECT state FROM authority_recovery_plans WHERE id=$1',
              [f.planId],
            )
          ).rows[0].state,
          'pending',
        )
        await approve(f)
        const key = randomUUID()
        const result = await apply(f, { idempotencyKey: key })
        assert.equal(result.status, 'applied')
        const client = await pool.connect()
        try {
          const profile = await getTechnicalAccessProfile(
            target,
            instanceId,
            client,
          )
          assert.deepEqual(profile.capabilities.sort(), [
            'technical.access.repair',
            'technical.audit.inspect',
          ])
          assert.equal(profile.capabilities.includes('accounts.manage'), false)
        } finally {
          client.release()
        }
        assert.deepEqual(await apply(f, { idempotencyKey: key }), result)
        await assert.rejects(apply(f), /approved|terminal/)
        await assert.rejects(
          invoke(operator, { ...f.input, expectedVersion: randomUUID() }),
          /Idempotency/,
        )
        const {
          rows: [audit],
        } = await pool.query(
          "SELECT count(*)::int AS count FROM governance_audit WHERE action='recovery.applied' AND target_id=$1",
          [f.planId],
        )
        assert.equal(audit.count, 1)
      },
    )
    await t.test(
      'scope, credentials, revocation, membership, closed incidents and stale source deny application',
      async () => {
        await assert.rejects(
          runAuthorityOperation(
            pool,
            { ...actors[operator], token: 'browser-session' },
            {
              action: 'propose_recovery',
              targetAccountId: target,
              grantId: randomUUID(),
              expectedVersion: randomUUID(),
              incidentId: randomUUID(),
              idempotencyKey: randomUUID(),
            },
          ),
          /credential/,
        )
        const cross = await fixture()
        await assert.rejects(
          invoke(operator, {
            ...cross.input,
            targetAccountId: outsider,
            idempotencyKey: randomUUID(),
          }),
          /authorized/,
        )
        for (const kind of [
          'source',
          'reviewer',
          'operator',
          'membership',
          'incident',
          'credential',
        ]) {
          const f = await fixture()
          await approve(f)
          if (kind === 'source')
            await pool.query(
              "UPDATE authority_technical_grants SET state='revoked' WHERE id=$1",
              [f.grant.id],
            )
          if (kind === 'reviewer')
            await pool.query(
              "UPDATE authority_operation_grants SET state='revoked' WHERE id=$1",
              [reviewGrant],
            )
          if (kind === 'operator')
            await pool.query(
              "UPDATE authority_operation_grants SET state='revoked' WHERE credential_id=$1 AND capability='recovery.propose'",
              [actors[operator].credentialId],
            )
          if (kind === 'membership')
            await pool.query(
              "UPDATE hub_accounts SET hub_access_status='suspended' WHERE id=$1",
              [target],
            )
          if (kind === 'incident')
            await pool.query(
              "UPDATE authority_incidents SET state='closed' WHERE id=$1",
              [f.incident.id],
            )
          if (kind === 'credential')
            await pool.query(
              "UPDATE authority_operator_credentials SET state='revoked' WHERE id=$1",
              [actors[reviewer].credentialId],
            )
          await assert.rejects(
            apply(f),
            /authorized|fresh|eligible|credential|incident/,
          )
          const {
            rows: [row],
          } = await pool.query(
            'SELECT state FROM authority_technical_grants WHERE id=$1',
            [f.grant.id],
          )
          assert.notEqual(row.state, 'active')
          await pool.query(
            "UPDATE authority_operation_grants SET state='active' WHERE instance_id=$1 AND state='revoked'",
            [instanceId],
          )
          await pool.query(
            "UPDATE authority_operator_credentials SET state='active' WHERE id=$1 AND state='revoked'",
            [actors[reviewer].credentialId],
          )
          await pool.query(
            "UPDATE hub_accounts SET hub_access_status='active' WHERE id=$1",
            [target],
          )
          // Reinstatement advances source versions; it cannot resurrect approval.
          if (['reviewer', 'operator', 'credential'].includes(kind))
            await assert.rejects(apply(f), /fresh/)
        }
      },
    )
    await t.test(
      'concurrent application writes once, and forced audit failure rolls state and replay back',
      async () => {
        const f = await fixture()
        await approve(f)
        const outcomes = await Promise.allSettled([apply(f), apply(f)])
        assert.equal(outcomes.filter((r) => r.status === 'fulfilled').length, 1)
        const blocked = await fixture()
        await approve(blocked)
        await pool.query(
          `CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='recovery.applied' AND NEW.target_id='${blocked.planId}' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$`,
        )
        await pool.query(
          `CREATE TRIGGER ${trigger} BEFORE INSERT ON governance_audit FOR EACH ROW EXECUTE FUNCTION ${trigger}()`,
        )
        const key = randomUUID()
        await assert.rejects(
          apply(blocked, { idempotencyKey: key }),
          /synthetic audit failure/,
        )
        const {
          rows: [row],
        } = await pool.query(
          'SELECT state FROM authority_technical_grants WHERE id=$1',
          [blocked.grant.id],
        )
        assert.equal(row.state, 'locked')
        const {
          rows: [plan],
        } = await pool.query(
          'SELECT state FROM authority_recovery_plans WHERE id=$1',
          [blocked.planId],
        )
        assert.equal(plan.state, 'approved')
        const { rowCount } = await pool.query(
          'SELECT 1 FROM authority_operation_replays WHERE idempotency_key=$1',
          [key],
        )
        assert.equal(rowCount, 0)
        await pool.query(`DROP TRIGGER ${trigger} ON governance_audit`)
        assert.equal(
          (await apply(blocked, { idempotencyKey: key })).status,
          'applied',
        )
      },
    )

    await t.test(
      'reviewer expiry during a source lock wait fails closed and same-key concurrency cannot repeat application',
      async () => {
        const f = await fixture()
        await approve(f)
        // A current reviewer grant is bounded before proposing and reviewing a
        // new exact plan; the source lock then delays application past its end.
        await pool.query(
          "UPDATE authority_operator_credentials SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=$1",
          [actors[reviewer].credentialId],
        )
        const bounded = await fixture()
        await approve(bounded)
        const holder = await pool.connect()
        let pending
        try {
          await holder.query('BEGIN')
          await holder.query(
            'SELECT id FROM authority_technical_grants WHERE id=$1 FOR UPDATE',
            [bounded.grant.id],
          )
          pending = apply(bounded).then(
            (value) => ({ value }),
            (error) => ({ error }),
          )
          await holder.query('SELECT pg_sleep(2.1)')
          await holder.query('COMMIT')
          assert.match((await pending).error.message, /credential|fresh/)
          assert.equal(
            (
              await pool.query(
                'SELECT state FROM authority_technical_grants WHERE id=$1',
                [bounded.grant.id],
              )
            ).rows[0].state,
            'locked',
          )
        } finally {
          await holder.query('ROLLBACK')
          holder.release()
          if (pending) await pending
        }
        await pool.query(
          "UPDATE authority_operator_credentials SET expires_at=clock_timestamp()+interval '1 day' WHERE id=$1",
          [actors[reviewer].credentialId],
        )
        const concurrent = await fixture()
        await approve(concurrent)
        const key = randomUUID()
        const outcomes = await Promise.allSettled([
          apply(concurrent, { idempotencyKey: key }),
          apply(concurrent, { idempotencyKey: key }),
        ])
        const succeeded = outcomes.find(
          (result) => result.status === 'fulfilled',
        )
        assert.ok(succeeded)
        assert.deepEqual(
          await apply(concurrent, { idempotencyKey: key }),
          succeeded.value,
        )
        assert.equal(
          (
            await pool.query(
              "SELECT count(*)::int AS n FROM governance_audit WHERE action='recovery.applied' AND target_id=$1",
              [concurrent.planId],
            )
          ).rows[0].n,
          1,
        )
      },
    )
    await t.test(
      'expiry during replay persistence rolls back application, audit and replay together',
      async () => {
        for (const expiringActor of [applier, reviewer, null]) {
          const f = await fixture(randomUUID(), expiringActor ? 3600 : 3)
          const key = randomUUID()
          const replayTrigger = `${trigger}_replay`
          try {
            await pool.query(
              `CREATE FUNCTION ${replayTrigger}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.instance_id='${instanceId}' AND NEW.action='apply_recovery' THEN PERFORM pg_sleep(3.1); END IF; RETURN NEW; END $$`,
            )
            await pool.query(
              `CREATE TRIGGER ${replayTrigger} BEFORE INSERT ON authority_operation_replays FOR EACH ROW EXECUTE FUNCTION ${replayTrigger}()`,
            )
            if (expiringActor)
              await pool.query(
                "UPDATE authority_operator_credentials SET expires_at=clock_timestamp()+interval '3 seconds' WHERE id=$1",
                [actors[expiringActor].credentialId],
              )
            // Bind approval to the current credential version before expiry.
            await approve(f)
            await assert.rejects(
              apply(f, { idempotencyKey: key }),
              /credential|fresh/,
            )
            assert.equal(
              (
                await pool.query(
                  'SELECT state FROM authority_technical_grants WHERE id=$1',
                  [f.grant.id],
                )
              ).rows[0].state,
              'locked',
            )
            assert.equal(
              (
                await pool.query(
                  'SELECT state FROM authority_recovery_plans WHERE id=$1',
                  [f.planId],
                )
              ).rows[0].state,
              'approved',
            )
            assert.equal(
              (
                await pool.query(
                  "SELECT 1 FROM governance_audit WHERE action='recovery.applied' AND target_id=$1",
                  [f.planId],
                )
              ).rowCount,
              0,
            )
            assert.equal(
              (
                await pool.query(
                  'SELECT 1 FROM authority_operation_replays WHERE instance_id=$1 AND idempotency_key=$2',
                  [instanceId, key],
                )
              ).rowCount,
              0,
            )
          } finally {
            await pool.query(
              `DROP TRIGGER IF EXISTS ${replayTrigger} ON authority_operation_replays`,
            )
            await pool.query(`DROP FUNCTION IF EXISTS ${replayTrigger}()`)
            if (expiringActor)
              await pool.query(
                "UPDATE authority_operator_credentials SET expires_at=clock_timestamp()+interval '1 day' WHERE id=$1",
                [actors[expiringActor].credentialId],
              )
          }
        }
      },
    )

    await t.test(
      'immutable patches, rejected plans, expiry and privacy remain enforced',
      async () => {
        const f = await fixture()
        await assert.rejects(
          pool.query(
            "UPDATE authority_recovery_plans SET payload=jsonb_set(payload,'{patch,capabilities}', '[\"content.publish\"]') WHERE id=$1",
            [f.planId],
          ),
          /immutable/,
        )
        await invoke(reviewer, {
          action: 'review_recovery',
          planId: f.planId,
          decision: 'reject',
        })
        await assert.rejects(apply(f), /approved|terminal/)
        const expired = await fixture()
        await approve(expired)
        // A real short-lived source produces a matching immutable short-lived plan.
        const {
          rows: [short],
        } = await pool.query(
          "UPDATE authority_technical_grants SET expires_at=clock_timestamp()+interval '1 second' WHERE id=$1 RETURNING version",
          [expired.grant.id],
        )
        const next = await invoke(operator, {
          ...expired.input,
          expectedVersion: short.version,
          idempotencyKey: randomUUID(),
        })
        await pool.query('SELECT pg_sleep(1.1)')
        assert.equal(
          (
            await invoke(reviewer, {
              action: 'review_recovery',
              planId: next.plan.planId,
              decision: 'approve',
            })
          ).status,
          'expired',
        )
        const { rows } = await pool.query(
          'SELECT after_data::text FROM governance_audit WHERE actor_id=ANY($1::uuid[])',
          [accounts],
        )
        for (const row of rows)
          for (const actor of Object.values(actors))
            assert.equal(row.after_data?.includes(actor.token), false)
        assert.equal(JSON.stringify(rows).includes('@example.invalid'), false)
      },
    )

    await t.test(
      'offline CLI opens/closes incidents, reserves output before application and accepts no browser credential',
      async () => {
        const opened = await invoke(operator, {
          action: 'open_recovery_incident',
          incidentReference: 'synthetic-private-incident',
        })
        await assert.rejects(
          invoke(outsider, {
            action: 'close_recovery_incident',
            incidentId: opened.incidentId,
            expectedVersion: opened.incidentVersion,
          }),
          /authorized/,
        )
        assert.equal(
          (
            await invoke(operator, {
              action: 'close_recovery_incident',
              incidentId: opened.incidentId,
              expectedVersion: opened.incidentVersion,
            })
          ).status,
          'closed',
        )
        await assert.rejects(
          invoke(operator, {
            action: 'close_recovery_incident',
            incidentId: opened.incidentId,
            expectedVersion: opened.incidentVersion,
          }),
          /fresh/,
        )
        const f = await fixture()
        await approve(f)
        const directory = mkdtempSync(
          path.join(tmpdir(), 'youngo-authority-command-'),
        )
        try {
          const inputPath = path.join(directory, 'input.json'),
            outputPath = path.join(directory, 'result.json')
          const input = {
            action: 'apply_recovery',
            targetAccountId: target,
            planId: f.planId,
            idempotencyKey: randomUUID(),
          }
          writeFileSync(inputPath, JSON.stringify(input))
          writeFileSync(outputPath, 'preserved-review-artifact')
          const env = {
            ...process.env,
            ENABLE_AUTHORITY_OPERATIONS: 'true',
            AUTHORITY_OPERATIONS_DATABASE_URL: testDatabaseUrl(),
            AUTHORITY_INSTANCE_ID: instanceId,
            AUTHORITY_OPERATOR_TOKEN: actors[applier].token,
          }
          const command = (output, override = {}) =>
            spawnSync(
              process.execPath,
              [
                '--import',
                'tsx',
                'scripts/admin/authority-operations.mjs',
                '--input',
                inputPath,
                '--output',
                output,
              ],
              {
                env: { ...env, ...override },
                encoding: 'utf8',
                windowsHide: true,
              },
            )
          const refused = command(outputPath)
          assert.equal(refused.status, 1)
          assert.equal(
            readFileSync(outputPath, 'utf8'),
            'preserved-review-artifact',
          )
          assert.equal(
            (
              await pool.query(
                'SELECT state FROM authority_recovery_plans WHERE id=$1',
                [f.planId],
              )
            ).rows[0].state,
            'approved',
          )
          const badPath = path.join(directory, 'bad.json')
          const bad = command(badPath, {
            AUTHORITY_OPERATOR_TOKEN: 'browser-session',
          })
          assert.equal(bad.status, 1)
          assert.equal(bad.stderr.includes('browser-session'), false)
          assert.equal(bad.stdout, '')
          const freshPath = path.join(directory, 'applied.json')
          const applied = command(freshPath)
          assert.equal(applied.status, 0)
          assert.equal(applied.stdout, '')
          assert.equal(
            JSON.parse(readFileSync(freshPath, 'utf8')).status,
            'applied',
          )
          assert.equal(existsSync(freshPath), true)
          assert.equal(
            readFileSync(freshPath, 'utf8').includes(actors[applier].token),
            false,
          )
          assert.equal(
            (
              await pool.query('SELECT role FROM hub_accounts WHERE id=$1', [
                target,
              ])
            ).rows[0].role,
            'admin',
          )
        } finally {
          rmSync(directory, { recursive: true, force: true })
        }
      },
    )

    await t.test(
      'audit failures roll proposal, independent review and rejection back; broad/agent grants cannot be stored',
      async () => {
        await assert.rejects(
          pool.query(
            "UPDATE authority_technical_grants SET capabilities=ARRAY['content.publish'] WHERE instance_id=$1",
            [instanceId],
          ),
          /check constraint/,
        )
        await assert.rejects(
          pool.query(
            "UPDATE authority_operator_credentials SET principal_type='agent' WHERE id=$1",
            [actors[operator].credentialId],
          ),
          /check constraint/,
        )
        const before = (
          await pool.query(
            'SELECT count(*)::int AS n FROM authority_recovery_plans WHERE instance_id=$1',
            [instanceId],
          )
        ).rows[0].n
        await pool.query(
          `CREATE OR REPLACE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='recovery.proposed' AND NEW.after_data->>'instanceId'='${instanceId}' THEN RAISE EXCEPTION 'synthetic proposal audit failure'; END IF; RETURN NEW; END $$`,
        )
        await pool.query(
          `CREATE TRIGGER ${trigger} BEFORE INSERT ON governance_audit FOR EACH ROW EXECUTE FUNCTION ${trigger}()`,
        )
        await assert.rejects(fixture(), /synthetic proposal audit failure/)
        assert.equal(
          (
            await pool.query(
              'SELECT count(*)::int AS n FROM authority_recovery_plans WHERE instance_id=$1',
              [instanceId],
            )
          ).rows[0].n,
          before,
        )
        await pool.query(`DROP TRIGGER ${trigger} ON governance_audit`)
        for (const decision of ['approve', 'reject']) {
          const f = await fixture()
          const action =
            decision === 'approve'
              ? 'recovery.reviewed'
              : 'recovery.expired_or_rejected'
          await pool.query(
            `CREATE OR REPLACE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='${action}' AND NEW.target_id='${f.planId}' THEN RAISE EXCEPTION 'synthetic review audit failure'; END IF; RETURN NEW; END $$`,
          )
          await pool.query(
            `CREATE TRIGGER ${trigger} BEFORE INSERT ON governance_audit FOR EACH ROW EXECUTE FUNCTION ${trigger}()`,
          )
          const key = randomUUID()
          await assert.rejects(
            invoke(reviewer, {
              action: 'review_recovery',
              planId: f.planId,
              decision,
              idempotencyKey: key,
            }),
            /synthetic review audit failure/,
          )
          const row = (
            await pool.query(
              'SELECT state,reviewer_credential_id FROM authority_recovery_plans WHERE id=$1',
              [f.planId],
            )
          ).rows[0]
          assert.equal(row.state, 'pending')
          assert.equal(row.reviewer_credential_id, null)
          assert.equal(
            (
              await pool.query(
                'SELECT 1 FROM authority_operation_replays WHERE idempotency_key=$1',
                [key],
              )
            ).rowCount,
            0,
          )
          await pool.query(`DROP TRIGGER ${trigger} ON governance_audit`)
          assert.equal(
            (
              await invoke(reviewer, {
                action: 'review_recovery',
                planId: f.planId,
                decision,
                idempotencyKey: key,
              })
            ).status,
            decision === 'approve' ? 'approved' : 'rejected',
          )
        }
      },
    )
  },
)
