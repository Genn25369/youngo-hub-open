import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { testDatabaseUrl } from '../scripts/ci/runtime.mjs'

test(
  'PostgreSQL decision integrity survives concurrency, stale review and audit failure',
  {
    skip: process.env.TEST_DATABASE_URL
      ? false
      : 'TEST_DATABASE_URL is not set',
  },
  async (t) => {
    process.env.DATABASE_URL = testDatabaseUrl()
    const service = await import('../server/modules/platform/service.ts')
    const { persistDecisionTransition } =
      await import('../server/modules/platform/decisionRepository.ts')
    const { planDecisionTransition } =
      await import('../server/modules/platform/decisionPolicy.ts')
    const { getPool } = await import('../server/lib/db.js')
    const pool = getPool()
    const { createApp } = await import('../server/app.js')
    const server = createApp().listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const origin = `http://127.0.0.1:${server.address().port}`
    const coordinator = { id: randomUUID(), role: 'member' },
      author = { id: randomUUID(), role: 'member' },
      publisher = { id: randomUUID(), role: 'member' }
    const ids = [coordinator.id, author.id, publisher.id]
    const body = `integrity-${randomUUID()}`
    const auditGuard = `decision_audit_${randomUUID().replaceAll('-', '')}`
    t.after(async () => {
      await new Promise((resolve) => server.close(resolve))
      await pool.query(
        `DROP TRIGGER IF EXISTS ${auditGuard} ON governance_audit`,
      )
      await pool.query(`DROP TRIGGER IF EXISTS ${auditGuard} ON platform_tasks`)
      await pool.query(`DROP FUNCTION IF EXISTS ${auditGuard}()`)
      await pool.query('DELETE FROM platform_tasks WHERE body_id=$1', [body])
      await pool.query(
        'DELETE FROM platform_decision_revisions WHERE decision_id IN (SELECT id FROM platform_decisions WHERE body_id=$1)',
        [body],
      )
      await pool.query('DELETE FROM platform_decisions WHERE body_id=$1', [
        body,
      ])
      await pool.query('DELETE FROM platform_bodies WHERE id=$1', [body])
      await pool.query(
        'DELETE FROM governance_audit WHERE actor_id=ANY($1::uuid[])',
        [ids],
      )
      await pool.query('DELETE FROM hub_accounts WHERE id=ANY($1::uuid[])', [
        ids,
      ])
      await pool.end()
    })
    for (const id of ids)
      await pool.query(
        `INSERT INTO hub_accounts(id,email,password_hash,password_salt,name,entity_type,membership_track,country,membership_policy_version,member_status,hub_access_status,membership_status,constituency_work_status,email_verified_at)
    VALUES($1,$2,'unused','unused','Synthetic decision actor','individual','constituency_work','Kenya','synthetic','verified','active','active','active',now())`,
        [id, `${id}@example.invalid`],
      )
    await pool.query(
      "INSERT INTO platform_bodies(id,name,kind) VALUES($1,'Synthetic decision body','operational_team')",
      [body],
    )
    for (const actor of [coordinator, author, publisher])
      await pool.query(
        `INSERT INTO account_assignments(account_id,scope_type,scope_id,role,ends_at)
    VALUES($1,'body',$2,$3,now()+interval '1 day')`,
        [
          actor.id,
          body,
          actor.id === coordinator.id ? 'coordinator' : 'member',
        ],
      )
    await pool.query(
      "INSERT INTO account_assignments(account_id,scope_type,scope_id,role,ends_at) VALUES($1,'team','content_publisher','member',now()+interval '1 day')",
      [publisher.id],
    )
    const createDecision = async (title = 'Synthetic decision') => {
      const id = randomUUID()
      await pool.query(
        `INSERT INTO platform_decisions(id,body_id,title,proposal,stage,process,policy_version,author_id)
      VALUES($1,$2,$4,'Synthetic proposal','voting','standard','synthetic-policy-v1',$3)`,
        [id, body, author.id, title],
      )
      await pool.query(
        "INSERT INTO platform_decision_revisions(decision_id,version,title,proposal,author_id) VALUES($1,1,$3,'Synthetic proposal',$2)",
        [id, author.id, title],
      )
      return id
    }
    const input = {
      version: 1,
      stage: 'adopted',
      reason: 'Record the synthetic reviewed outcome',
      evidence: 'Synthetic ballot evidence',
      electorateSize: 100,
      votesFor: 4,
      votesAgainst: 2,
    }
    const row = async (id) =>
      (await pool.query('SELECT * FROM platform_decisions WHERE id=$1', [id]))
        .rows[0]
    const count = async (sql, id) =>
      Number((await pool.query(sql, [id])).rows[0].n)
    const decisionId = await createDecision()
    await t.test(
      'concurrent confirmations produce one outcome, one audit and one follow-up task',
      async () => {
        const results = await Promise.allSettled([
          service.transition(coordinator, decisionId, input),
          service.transition(coordinator, decisionId, input),
        ])
        assert.equal(
          results.filter((result) => result.status === 'fulfilled').length,
          1,
        )
        assert.equal(
          results.find((result) => result.status === 'rejected').reason.status,
          409,
        )
        const decision = await row(decisionId)
        assert.equal(decision.stage, 'adopted')
        assert.equal(decision.version, 2)
        assert.equal(
          await count(
            "SELECT count(*) AS n FROM governance_audit WHERE target_id=$1 AND action='decision.adopted'",
            decisionId,
          ),
          1,
        )
        assert.equal(
          await count(
            'SELECT count(*) AS n FROM platform_tasks WHERE decision_id=$1',
            decisionId,
          ),
          1,
        )
        const audit = (
          await pool.query(
            "SELECT after_data FROM governance_audit WHERE target_id=$1 AND action='decision.adopted'",
            [decisionId],
          )
        ).rows[0].after_data
        assert.equal(audit.previousVersion, 1)
        assert.equal(audit.version, 2)
        assert.equal(audit.policyVersion, 'synthetic-policy-v1')
        assert.equal(audit.previousStage, 'voting')
      },
    )
    await t.test(
      'repository compare-and-set rejects a stale evaluated plan',
      async () => {
        const stale = planDecisionTransition(
          {
            stage: 'voting',
            process: 'standard',
            version: 1,
            deadline_at: null,
            snap_hours: 24,
          },
          input,
          { red: false, grey: false },
          new Date(),
        )
        await assert.rejects(
          service.transaction((client) =>
            persistDecisionTransition(client, decisionId, stale),
          ),
          (error) => error.status === 409,
        )
        assert.equal((await row(decisionId)).version, 2)
        assert.equal(
          await count(
            'SELECT count(*) AS n FROM platform_tasks WHERE decision_id=$1',
            decisionId,
          ),
          1,
        )
      },
    )
    await t.test(
      'publication and withdrawal invalidate prior reviews and resist replay',
      async () => {
        const results = await Promise.allSettled([
          service.publishDecision(publisher, decisionId, 2),
          service.publishDecision(publisher, decisionId, 2),
        ])
        assert.equal(
          results.filter((result) => result.status === 'fulfilled').length,
          1,
        )
        assert.equal(
          results.find((result) => result.status === 'rejected').reason.status,
          409,
        )
        assert.equal((await row(decisionId)).version, 3)
        await service.withdrawPublication(publisher, 'decision', decisionId, {
          version: 3,
          reason: 'Synthetic disclosure correction',
        })
        assert.equal((await row(decisionId)).version, 4)
        await assert.rejects(
          service.publishDecision(publisher, decisionId, 2),
          (error) => error.status === 409,
        )
        await assert.rejects(
          service.withdrawPublication(publisher, 'decision', decisionId, {
            version: 3,
            reason: 'Stale withdrawal',
          }),
          (error) => error.status === 409,
        )
        assert.equal((await row(decisionId)).is_public, false)
        await service.publishDecision(publisher, decisionId, 4)
        await assert.rejects(
          service.withdrawPublication(publisher, 'decision', decisionId, {
            version: 4,
            reason: 'Old pre-publication review',
          }),
          (error) => error.status === 409,
        )
        const final = await row(decisionId)
        assert.equal(final.version, 5)
        assert.equal(final.is_public, true)
        assert.equal(final.stage, 'adopted')
        assert.equal(
          await count(
            "SELECT count(*) AS n FROM governance_audit WHERE target_id=$1 AND action='decision.published'",
            decisionId,
          ),
          2,
        )
      },
    )
    await t.test(
      'Intelligence queries cite only published adopted decisions and immediately respect withdrawal',
      async (scenario) => {
        const query = `evidence${randomUUID().replaceAll('-', '')}`
        const fingerprint = createHash('sha256')
          .update(query)
          .digest('hex')
          .slice(0, 16)
        scenario.after(() =>
          pool.query(
            'DELETE FROM intelligence_queries WHERE query_text=ANY($1::text[])',
            [[query, `[public-query:${fingerprint}]`]],
          ),
        )
        const publishedId = await createDecision(query)
        const privateId = await createDecision(query)
        const wrongStageId = await createDecision(query)
        await service.transition(coordinator, publishedId, input)
        await service.transition(coordinator, privateId, input)
        await service.publishDecision(publisher, publishedId, 2)
        await pool.query(
          "UPDATE platform_decisions SET is_public=true,proposal='Hidden stage evidence' WHERE id=$1",
          [wrongStageId],
        )
        const { createSession } = await import('../server/lib/accounts.js')
        const session = await createSession(coordinator.id)
        const search = async (privateQuery = false) => {
          const response = await fetch(
            `${origin}/api/intelligence/${privateQuery ? 'query' : 'public/query'}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(privateQuery
                  ? { Authorization: `Bearer ${session.token}` }
                  : {}),
              },
              body: JSON.stringify({ query }),
            },
          )
          assert.equal(response.status, 200)
          assert.equal(response.headers.get('cache-control'), 'no-store')
          return response.json()
        }
        for (const privateQuery of [false, true]) {
          const result = await search(privateQuery)
          const decisions = result.evidence.filter(
            (item) => item.sourceType === 'decision',
          )
          assert.deepEqual(
            decisions.map((item) => item.sourceId),
            [publishedId],
          )
          const evidence = decisions[0]
          assert.equal(evidence.audience, 'public')
          assert.equal(evidence.metadata.version, 3)
          assert.equal(evidence.metadata.policyVersion, 'synthetic-policy-v1')
          assert.equal(
            evidence.url,
            `/about/organisation#decision-${publishedId}`,
          )
          assert.ok(
            result.synthesis.citations.some(
              (citation) =>
                citation.evidenceId === evidence.id &&
                citation.url === evidence.url,
            ),
          )
          assert.match(result.synthesis.caveat, /verify/i)
          assert.equal(
            JSON.stringify(decisions).includes('Synthetic ballot evidence'),
            false,
          )
          assert.equal(
            JSON.stringify(decisions).includes('@example.invalid'),
            false,
          )
        }
        assert.equal(
          await count(
            'SELECT count(*) AS n FROM intelligence_queries WHERE actor_id IS NULL AND query_text=$1',
            `[public-query:${fingerprint}]`,
          ),
          1,
        )
        assert.equal(
          await count(
            'SELECT count(*) AS n FROM intelligence_queries WHERE actor_id IS NULL AND query_text=$1',
            query,
          ),
          0,
        )
        const privateLog = await pool.query(
          'SELECT query_text FROM intelligence_queries WHERE actor_id=$1 AND query_text=$2',
          [coordinator.id, query],
        )
        assert.equal(privateLog.rowCount, 1)
        const audit = await pool.query(
          "SELECT id FROM governance_audit WHERE actor_id=$1 AND action='intelligence.query' AND target_id=$2",
          [coordinator.id, fingerprint],
        )
        assert.equal(audit.rowCount, 1)
        await service.withdrawPublication(publisher, 'decision', publishedId, {
          version: 3,
          reason: 'Withdraw synthetic Intelligence evidence',
        })
        for (const privateQuery of [false, true]) {
          const result = await search(privateQuery)
          assert.equal(
            result.evidence.some((item) => item.sourceType === 'decision'),
            false,
          )
          assert.equal(
            result.synthesis.citations.some((item) =>
              item.url.includes(publishedId),
            ),
            false,
          )
        }
        const { queryIntelligenceFromSources } =
          await import('../server/lib/intelligence.js')
        const originalQuery = pool.query
        try {
          pool.query = async () => {
            throw new Error('Synthetic unavailable decision source')
          }
          await assert.rejects(
            queryIntelligenceFromSources({ query }),
            /Synthetic unavailable decision source/,
          )
        } finally {
          pool.query = originalQuery
        }
      },
    )
    await t.test(
      'public Council aliases share reviewed canonical records and cannot expose private decisions',
      async () => {
        const hiddenId = await createDecision()
        await pool.query(
          "UPDATE platform_decisions SET is_public=true,proposal='Private proposal marker' WHERE id=$1",
          [hiddenId],
        )
        const maintained = await fetch(`${origin}/api/platform/public`).then(
          (response) => response.json(),
        )
        const publicRecord = maintained.decisions.find(
          (decision) => decision.id === decisionId,
        )
        const response = await fetch(`${origin}/api/council?state=decided`)
        assert.equal(response.status, 200)
        assert.equal(response.headers.get('cache-control'), 'no-store')
        const council = await response.json()
        const alias = council.items.find(
          (decision) => decision.id === decisionId,
        )
        assert.equal(alias.summary, publicRecord.proposal)
        assert.equal(alias.outcomeNote, publicRecord.outcome)
        assert.equal(alias.policyVersion, publicRecord.policyVersion)
        assert.equal(alias.decidedAt, publicRecord.decidedAt)
        assert.equal(alias.slug, decisionId)
        assert.equal(alias.version, 5)
        assert.equal(alias.proposer, null)
        assert.deepEqual(alias.statusLog, [])
        assert.equal(
          JSON.stringify(council).includes('Private proposal marker'),
          false,
        )
        assert.equal(JSON.stringify(alias).includes('@example.invalid'), false)
        assert.equal(
          council.items.some((decision) => decision.id === hiddenId),
          false,
        )
        assert.equal(
          (await fetch(`${origin}/api/council/${hiddenId}`)).status,
          404,
        )
        assert.equal(
          (await fetch(`${origin}/api/council/not-a-real-legacy-slug`)).status,
          404,
        )
        assert.deepEqual(
          (
            await fetch(`${origin}/api/council?state=active`).then((result) =>
              result.json(),
            )
          ).items,
          [],
        )
        const detail = await fetch(`${origin}/api/council/${decisionId}`).then(
          (result) => result.json(),
        )
        assert.deepEqual(detail, alias)
        await service.withdrawPublication(publisher, 'decision', decisionId, {
          version: 5,
          reason: 'Synthetic public register withdrawal',
        })
        assert.equal(
          (await fetch(`${origin}/api/council/${decisionId}`)).status,
          404,
        )
        assert.equal(
          (
            await fetch(`${origin}/api/platform/public`).then((result) =>
              result.json(),
            )
          ).decisions.some((decision) => decision.id === decisionId),
          false,
        )
        const scoped = await service.scopedActiveCouncil(coordinator)
        assert.ok(scoped.some((decision) => decision.id === hiddenId))
        assert.equal(
          scoped.some((decision) => decision.id === decisionId),
          false,
        )
        assert.deepEqual(
          await service
            .scopedActiveCouncil({ id: author.id, role: 'member' })
            .then(async (records) => {
              await pool.query(
                "UPDATE account_assignments SET status='inactive' WHERE account_id=$1 AND scope_type='body'",
                [author.id],
              )
              assert.ok(records.some((decision) => decision.id === hiddenId))
              return service.scopedActiveCouncil(author)
            }),
          [],
        )
      },
    )
    await t.test(
      'audit failure rolls back the outcome and retry creates exactly one follow-up',
      async () => {
        const failureId = await createDecision()
        // The harness requires a disposable loopback DB. This trigger fails only
        // this synthetic decision's audit; cleanup always removes the test objects.
        await pool.query(`CREATE FUNCTION ${auditGuard}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.target_id='${failureId}' AND NEW.action='decision.adopted' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF;
      RETURN NEW; END $$`)
        await pool.query(
          `CREATE TRIGGER ${auditGuard} BEFORE INSERT ON governance_audit FOR EACH ROW EXECUTE FUNCTION ${auditGuard}()`,
        )
        await assert.rejects(
          service.transition(coordinator, failureId, input),
          /synthetic audit failure/,
        )
        const failed = await row(failureId)
        assert.equal(failed.version, 1)
        assert.equal(failed.stage, 'voting')
        assert.equal(failed.outcome_evidence, null)
        assert.equal(failed.votes_for, null)
        assert.equal(
          await count(
            'SELECT count(*) AS n FROM platform_tasks WHERE decision_id=$1',
            failureId,
          ),
          0,
        )
        assert.equal(
          await count(
            'SELECT count(*) AS n FROM governance_audit WHERE target_id=$1',
            failureId,
          ),
          0,
        )
        await pool.query(`DROP TRIGGER ${auditGuard} ON governance_audit`)
        await pool.query(`DROP FUNCTION ${auditGuard}()`)
        await service.transition(coordinator, failureId, input)
        assert.equal((await row(failureId)).version, 2)
        assert.equal(
          await count(
            'SELECT count(*) AS n FROM platform_tasks WHERE decision_id=$1',
            failureId,
          ),
          1,
        )
      },
    )
    await t.test(
      'follow-up failure also rolls back the already-written audit and outcome',
      async () => {
        const failureId = await createDecision()
        await pool.query(`CREATE FUNCTION ${auditGuard}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.decision_id='${failureId}' THEN RAISE EXCEPTION 'synthetic follow-up failure'; END IF;
        RETURN NEW; END $$`)
        await pool.query(
          `CREATE TRIGGER ${auditGuard} BEFORE INSERT ON platform_tasks FOR EACH ROW EXECUTE FUNCTION ${auditGuard}()`,
        )
        await assert.rejects(
          service.transition(coordinator, failureId, input),
          /synthetic follow-up failure/,
        )
        const failed = await row(failureId)
        assert.equal(failed.version, 1)
        assert.equal(failed.stage, 'voting')
        assert.equal(failed.outcome_evidence, null)
        assert.equal(
          await count(
            'SELECT count(*) AS n FROM governance_audit WHERE target_id=$1',
            failureId,
          ),
          0,
        )
        assert.equal(
          await count(
            'SELECT count(*) AS n FROM platform_tasks WHERE decision_id=$1',
            failureId,
          ),
          0,
        )
      },
    )
  },
)
