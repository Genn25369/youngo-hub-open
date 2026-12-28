import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { runAuthorityOperation } from '../../server/modules/authority/operations.ts'
import { createAuthorityReviewPacket } from '../../server/modules/authority/review.ts'
import { getAuthorityShadowReport } from '../../server/lib/access.js'

// Called only after backup-rehearsal validates the explicit disposable loopback
// URL. Exercise real services so backup coverage includes reviewed immutable
// plans, narrow technical access, authority versions, audits and replay rows.
export async function seedAuthorityBackup(pool) {
  const instanceId = `authority-backup-${randomUUID()}`
  const accounts = [randomUUID(), randomUUID(), randomUUID()]
  const [operator, reviewer, target] = accounts
  const actors = {}
  const cleanup = async () => {
    for (const table of [
      'authority_operation_replays',
      'authority_verified_reviews',
      'authority_recovery_plans',
      'authority_incidents',
      'authority_technical_grants',
      'authority_operation_grants',
    ])
      await pool.query(`DELETE FROM ${table} WHERE instance_id=$1`, [
        instanceId,
      ])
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
  }
  try {
    for (const id of accounts)
      await pool.query(
        `INSERT INTO hub_accounts(id,email,password_hash,password_salt,name,entity_type,membership_track,country,membership_policy_version,member_status,hub_access_status,membership_status,constituency_work_status,email_verified_at) VALUES($1,$2,'unused','unused','Synthetic authority backup actor','individual','constituency_work','Kenya','synthetic-backup','verified','active','active','active',now())`,
        [id, `${id}@example.invalid`],
      )
    for (const id of [operator, reviewer]) {
      const token = `authority_${randomBytes(32).toString('hex')}`
      const {
        rows: [credential],
      } = await pool.query(
        `INSERT INTO authority_operator_credentials(account_id,token_hash,expires_at,evidence_reference) VALUES($1,$2,clock_timestamp()+interval '1 day','synthetic-backup-human-verification') RETURNING id`,
        [id, createHash('sha256').update(token).digest('hex')],
      )
      actors[id] = { token, instanceId, credentialId: credential.id }
    }
    for (const [actor, capability] of [
      [operator, 'recovery.propose'],
      [reviewer, 'recovery.review'],
      [reviewer, 'recovery.apply'],
      [reviewer, 'recovery.inspect'],
      [reviewer, 'authority.review'],
    ])
      await pool.query(
        `INSERT INTO authority_operation_grants(credential_id,instance_id,target_account_id,capability,starts_at,expires_at,evidence_reference) VALUES($1,$2,$3,$4,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 day','synthetic-backup-authority')`,
        [actors[actor].credentialId, instanceId, target, capability],
      )
    const invoke = (database, id, input) =>
      runAuthorityOperation(database, actors[id], {
        targetAccountId: target,
        idempotencyKey: randomUUID(),
        ...input,
      })
    const incident = await invoke(pool, operator, {
      action: 'open_recovery_incident',
      incidentReference: 'synthetic-backup-incident',
    })
    const create = async () => {
      const {
        rows: [grant],
      } = await pool.query(
        `INSERT INTO authority_technical_grants(instance_id,target_account_id,state,expires_at,capabilities) VALUES($1,$2,'locked',clock_timestamp()+interval '1 hour',ARRAY['technical.access.repair','technical.audit.inspect']) RETURNING id,version`,
        [instanceId, target],
      )
      const proposal = await invoke(pool, operator, {
        action: 'propose_recovery',
        grantId: grant.id,
        expectedVersion: grant.version,
        incidentId: incident.incidentId,
      })
      await invoke(pool, reviewer, {
        action: 'review_recovery',
        planId: proposal.plan.planId,
        decision: 'approve',
      })
      return proposal.plan.planId
    }
    const planId = await create()
    const applyInput = {
      action: 'apply_recovery',
      planId,
      idempotencyKey: randomUUID(),
    }
    const application = await invoke(pool, reviewer, applyInput)
    const approvedPlanId = await create()
    const client = await pool.connect()
    let packet
    try {
      packet = createAuthorityReviewPacket(
        await getAuthorityShadowReport(client, target, new Date()),
      )
    } finally {
      client.release()
    }
    const saved = await invoke(pool, reviewer, {
      action: 'record_authority_review',
      review: {
        ...packet.reviewTemplate,
        reviewerReference: reviewer,
        decisions: packet.items.map((item) => ({
          itemId: item.id,
          decision: ['blocker', 'coverage'].includes(item.kind)
            ? 'acknowledged_unresolved'
            : 'needs_evidence',
          rationale: 'Synthetic backup review only',
          evidenceReferences: ['synthetic-backup-policy'],
        })),
      },
    })
    return {
      cleanup,
      async verifyCleanup() {
        for (const table of [
          'authority_operation_replays',
          'authority_verified_reviews',
          'authority_recovery_plans',
          'authority_incidents',
          'authority_technical_grants',
          'authority_operation_grants',
        ]) {
          if (
            (
              await pool.query(
                `SELECT 1 FROM ${table} WHERE instance_id=$1 LIMIT 1`,
                [instanceId],
              )
            ).rowCount
          )
            return false
        }
        for (const [table, field] of [
          ['hub_accounts', 'id'],
          ['authority_operator_credentials', 'account_id'],
          ['governance_audit', 'actor_id'],
        ]) {
          if (
            (
              await pool.query(
                `SELECT 1 FROM ${table} WHERE ${field}=ANY($1::uuid[]) LIMIT 1`,
                [accounts],
              )
            ).rowCount
          )
            return false
        }
        return true
      },
      async rehearseCLI(command) {
        const checks = []
        const passed = (id) => checks.push({ id, status: 'passed' })
        const call = (actor, input, expectFailure = false) =>
          command(
            actors[actor],
            { targetAccountId: target, idempotencyKey: randomUUID(), ...input },
            expectFailure,
          )
        const opened = await call(operator, {
          action: 'open_recovery_incident',
          incidentReference: 'synthetic-cli-lockout-rehearsal',
        })
        assert.equal(opened.status, 'open')
        passed('incident_created_through_cli')
        const {
          rows: [grant],
        } = await pool.query(
          `INSERT INTO authority_technical_grants(instance_id,target_account_id,state,expires_at,capabilities) VALUES($1,$2,'locked',clock_timestamp()+interval '1 hour',ARRAY['technical.access.repair','technical.audit.inspect']) RETURNING id,version`,
          [instanceId, target],
        )
        const proposed = await call(operator, {
          action: 'propose_recovery',
          grantId: grant.id,
          expectedVersion: grant.version,
          incidentId: opened.incidentId,
        })
        const exactPlan = proposed.plan.planId
        await call(
          operator,
          { action: 'review_recovery', planId: exactPlan, decision: 'approve' },
          true,
        )
        passed('unscoped_reviewer_denied')
        await call(
          reviewer,
          { action: 'apply_recovery', planId: exactPlan },
          true,
        )
        assert.equal(
          (
            await pool.query(
              'SELECT state FROM authority_technical_grants WHERE id=$1',
              [grant.id],
            )
          ).rows[0].state,
          'locked',
        )
        passed('application_before_independent_review_denied')
        for (const decision of [['reject'], ['approve']])
          await call(
            reviewer,
            { action: 'review_recovery', planId: exactPlan, decision },
            true,
          )
        const {
          rows: [unreviewed],
        } = await pool.query(
          'SELECT state,reviewer_credential_id,reviewer_binding,reviewed_at FROM authority_recovery_plans WHERE id=$1',
          [exactPlan],
        )
        assert.deepEqual(unreviewed, {
          state: 'pending',
          reviewer_credential_id: null,
          reviewer_binding: null,
          reviewed_at: null,
        })
        assert.equal(
          (
            await pool.query(
              "SELECT 1 FROM governance_audit WHERE action='recovery.reviewed' AND target_id=$1",
              [exactPlan],
            )
          ).rowCount,
          0,
        )
        assert.equal(
          (
            await pool.query(
              "SELECT 1 FROM authority_operation_replays WHERE instance_id=$1 AND action='review_recovery' AND result->>'planId'=$2",
              [instanceId, exactPlan],
            )
          ).rowCount,
          0,
        )
        passed('non_string_review_decision_denied_without_approval')
        assert.equal(
          (
            await call(reviewer, {
              action: 'review_recovery',
              planId: exactPlan,
              decision: 'approve',
            })
          ).status,
          'approved',
        )
        passed('independent_exact_plan_reviewed')
        const request = {
          action: 'apply_recovery',
          planId: exactPlan,
          idempotencyKey: randomUUID(),
        }
        const result = await call(reviewer, request)
        assert.equal(result.status, 'applied')
        passed('stored_reviewed_patch_applied')
        assert.deepEqual(await call(reviewer, request), result)
        assert.equal(
          (
            await pool.query(
              "SELECT count(*)::int AS n FROM governance_audit WHERE action='recovery.applied' AND target_id=$1",
              [exactPlan],
            )
          ).rows[0].n,
          1,
        )
        passed('separate_process_replay_does_not_repeat_application')
        const inspected = await call(reviewer, {
          action: 'inspect_recovery',
          planId: exactPlan,
        })
        assert.deepEqual(inspected.technicalAccess.capabilities, [
          'technical.access.repair',
          'technical.audit.inspect',
        ])
        assert.equal(
          (
            await pool.query('SELECT role FROM hub_accounts WHERE id=$1', [
              target,
            ])
          ).rows[0].role,
          'member',
        )
        assert.equal(
          (
            await pool.query(
              'SELECT 1 FROM account_assignments WHERE account_id=$1',
              [target],
            )
          ).rowCount,
          0,
        )
        passed('only_narrow_technical_scope_restored')
        const assessed = await call(reviewer, {
          action: 'assess_authority_review',
          reviewId: saved.reviewId,
        })
        assert.equal(assessed.status, 'recorded')
        assert.equal(assessed.authorizationVerified, true)
        assert.equal(assessed.cutoverSupported, false)
        passed('synthetic_authority_review_fresh_and_no_cutover')
        await pool.query(
          "UPDATE authority_operation_grants SET state='revoked' WHERE credential_id=$1 AND instance_id=$2 AND capability='recovery.review'",
          [actors[reviewer].credentialId, instanceId],
        )
        await call(
          reviewer,
          { action: 'apply_recovery', planId: approvedPlanId },
          true,
        )
        passed('revoked_reviewer_blocks_application')
        await pool.query(
          "UPDATE authority_operation_grants SET state='active' WHERE credential_id=$1 AND instance_id=$2 AND capability='recovery.review'",
          [actors[reviewer].credentialId, instanceId],
        )
        await call(
          reviewer,
          { action: 'apply_recovery', planId: approvedPlanId },
          true,
        )
        assert.equal(
          (
            await pool.query(
              'SELECT state FROM authority_recovery_plans WHERE id=$1',
              [approvedPlanId],
            )
          ).rows[0].state,
          'approved',
        )
        passed('reinstatement_does_not_resurrect_old_approval')
        await command(
          { ...actors[reviewer], token: 'browser-session' },
          {
            action: 'inspect_recovery',
            targetAccountId: target,
            idempotencyKey: randomUUID(),
            planId: exactPlan,
          },
          true,
        )
        passed('browser_session_credential_denied')
        return checks
      },
      async verify(restored) {
        assert.deepEqual(
          await invoke(restored, reviewer, applyInput),
          application,
          'Restored idempotency must not reapply or extend recovery.',
        )
        const inspected = await invoke(restored, reviewer, {
          action: 'inspect_recovery',
          planId,
        })
        assert.equal(inspected.status, 'applied')
        assert.deepEqual(inspected.technicalAccess.capabilities, [
          'technical.access.repair',
          'technical.audit.inspect',
        ])
        const assessed = await invoke(restored, reviewer, {
          action: 'assess_authority_review',
          reviewId: saved.reviewId,
        })
        assert.equal(assessed.status, 'recorded')
        assert.equal(assessed.authorizationVerified, true)
        assert.equal(assessed.cutoverSupported, false)
        assert.equal(
          (
            await invoke(restored, reviewer, {
              action: 'apply_recovery',
              planId: approvedPlanId,
            })
          ).status,
          'applied',
          'Restored exact approval must remain usable only through the same scoped application boundary.',
        )
        const {
          rows: [audit],
        } = await restored.query(
          "SELECT count(*)::int AS n FROM governance_audit WHERE action='recovery.applied' AND target_id=$1",
          [planId],
        )
        assert.equal(audit.n, 1)
      },
    }
  } catch (error) {
    await cleanup()
    throw error
  }
}
