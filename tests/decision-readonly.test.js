import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { testDatabaseUrl } from '../scripts/ci/runtime.mjs'

test(
  'signed-in members outside a body can read its DMP decisions read-only; signed-out visitors cannot',
  {
    skip: process.env.TEST_DATABASE_URL
      ? false
      : 'TEST_DATABASE_URL is not set',
  },
  async (t) => {
    process.env.DATABASE_URL = testDatabaseUrl()
    const { getPool } = await import('../server/lib/db.js')
    const { createSession } = await import('../server/lib/accounts.js')
    const { createApp } = await import('../server/app.js')
    const pool = getPool()
    const server = createApp().listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const origin = 'http://127.0.0.1:' + server.address().port
    const bodyMember = randomUUID()
    const outsider = randomUUID()
    const ids = [bodyMember, outsider]
    const body = 'readonly-' + randomUUID()
    const decision = randomUUID()
    t.after(async () => {
      await new Promise((resolve) => server.close(resolve))
      await pool.query(
        'DELETE FROM platform_contributions WHERE decision_id=$1',
        [decision],
      )
      await pool.query(
        'DELETE FROM platform_decision_revisions WHERE decision_id=$1',
        [decision],
      )
      await pool.query('DELETE FROM platform_decisions WHERE id=$1', [decision])
      await pool.query('DELETE FROM platform_bodies WHERE id=$1', [body])
      await pool.query(
        'DELETE FROM governance_audit WHERE actor_id=ANY($1::uuid[])',
        [ids],
      )
      await pool.query('DELETE FROM hub_accounts WHERE id=ANY($1::uuid[])', [
        ids,
      ])
    })
    for (const id of ids)
      await pool.query(
        "INSERT INTO hub_accounts(id,email,password_hash,password_salt,name,entity_type,membership_track,country,membership_policy_version,member_status,hub_access_status,membership_status,constituency_work_status,email_verified_at) VALUES($1,$2,'unused','unused','Synthetic reader','individual','constituency_work','Kenya','synthetic','verified','active','active','active',now())",
        [id, id + '@example.invalid'],
      )
    await pool.query(
      "INSERT INTO platform_bodies(id,name,kind) VALUES($1,'Synthetic read-only body','operational_team')",
      [body],
    )
    await pool.query(
      "INSERT INTO account_assignments(account_id,scope_type,scope_id,role,ends_at) VALUES($1,'body',$2,'member',now()+interval '1 day')",
      [bodyMember, body],
    )
    await pool.query(
      "INSERT INTO platform_decisions(id,body_id,title,proposal,stage,process,policy_version,author_id,deadline_at) VALUES($1,$2,'Synthetic body decision','Synthetic proposal','consultation','standard','synthetic-policy-v1',$3,now()+interval '3 days')",
      [decision, body, bodyMember],
    )
    await pool.query(
      "INSERT INTO platform_decision_revisions(decision_id,version,title,proposal,author_id) VALUES($1,1,'Synthetic body decision','Synthetic proposal',$2)",
      [decision, bodyMember],
    )
    const call = async (path, token, options = {}) => {
      const res = await fetch(origin + '/api/platform' + path, {
        method: options.method || 'GET',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: 'Bearer ' + token } : {}),
        },
        ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      })
      return { status: res.status, data: await res.json().catch(() => null) }
    }
    const outsiderToken = (await createSession(outsider)).token
    const memberToken = (await createSession(bodyMember)).token

    // Signed out: nothing.
    assert.equal((await call('/overview')).status, 401)
    assert.equal((await call('/decisions/' + decision)).status, 401)

    // Signed-in member outside the body: sees the decision, read-only.
    const overview = await call('/overview', outsiderToken)
    assert.equal(overview.status, 200)
    assert.ok(overview.data.decisions.some((d) => d.id === decision))
    const detail = await call('/decisions/' + decision, outsiderToken)
    assert.equal(detail.status, 200)
    assert.equal(detail.data.decision.id, decision)
    assert.equal(detail.data.canParticipate, false)
    assert.equal(detail.data.canManage, false)
    const comment = await call(
      '/decisions/' + decision + '/contributions',
      outsiderToken,
      {
        method: 'POST',
        body: { kind: 'comment', text: 'Should not be accepted' },
      },
    )
    assert.equal(comment.status, 403)
    const transition = await call(
      '/decisions/' + decision + '/transition',
      outsiderToken,
      {
        method: 'POST',
        body: {
          version: 1,
          stage: 'decision',
          reason: 'Should not be accepted',
        },
      },
    )
    assert.equal(transition.status, 403)

    // Body member keeps participation.
    const own = await call('/decisions/' + decision, memberToken)
    assert.equal(own.status, 200)
    assert.equal(own.data.canParticipate, true)
  },
)
