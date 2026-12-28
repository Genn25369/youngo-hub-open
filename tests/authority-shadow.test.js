import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { compareAuthority } from '../server/modules/authority/shadow.ts'
import {
  authorityShadowReport,
  parseShadowArgs,
} from '../scripts/admin/authority-shadow.mjs'
import {
  createAuthorityReviewPacket,
  checkAuthorityReview,
} from '../server/modules/authority/review.ts'

const now = new Date('2026-10-04T12:00:00Z')
const account = {
  id: 'synthetic-account',
  role: 'member',
  membership_track: 'constituency_work',
  constituency_work_status: 'active',
  membership_status: 'active',
  hub_access_status: 'active',
}
const grant = {
  id: 'synthetic-grant',
  scope_type: 'working_group',
  scope_id: 'finance',
  role: 'contact',
  status: 'active',
  starts_at: '2026-01-01T00:00:00Z',
  ends_at: '2027-01-01T00:00:00Z',
  assigned_by: 'synthetic-appointer',
  evidence_present: true,
}
const report = (rows = [grant], changes = {}) =>
  compareAuthority(
    {
      account: { ...account, ...changes },
      assignments: rows,
      bodyScopes: ['finance'],
    },
    now,
  )

test('shadow mapping retains evidenced scoped grants and can never be an access profile', () => {
  const result = report()
  assert.equal(result.authoritative, false)
  assert.equal(result.cutoverSupported, false)
  assert.equal(result.reviewStatus, 'unreviewed')
  assert.equal(result.capabilities, undefined)
  assert.equal(result.grants[0].sourceId, grant.id)
  assert.equal(result.grants[0].disposition, 'candidate')
  assert.deepEqual(result.gained, [])
  assert.deepEqual(result.lost, [])
})
test('shadow mapping keeps a session publisher apart from Contact Points', () => {
  const result = report([{ ...grant, role: 'session_publisher' }])
  assert.equal(result.grants[0].disposition, 'candidate')
  assert.deepEqual(result.gained, [])
  assert.deepEqual(result.lost, [])
})
test('shadow comparison explains unsupported provenance without changing legacy grants', () => {
  for (const changes of [{ evidence_present: false }, { assigned_by: null }]) {
    const result = report([{ ...grant, ...changes }])
    assert.ok(result.current.includes('wg.manage:finance'))
    assert.ok(result.lost.includes('wg.manage:finance'))
    assert.equal(result.grants[0].disposition, 'missing_appointment_provenance')
  }
})

test('open-ended appointments require review rather than invented mandate dates', () => {
  const result = report([{ ...grant, ends_at: null }])
  assert.equal(result.grants[0].disposition, 'missing_validity_end')
  assert.equal(result.proposed.includes('wg.manage:finance'), false)
  assert.ok(result.current.includes('wg.manage:finance'))
})
test('shadow validity is start-inclusive, end-exclusive and revocation-sensitive', () => {
  assert.ok(
    report([{ ...grant, starts_at: now }]).proposed.includes(
      'wg.manage:finance',
    ),
  )
  for (const changes of [
    { ends_at: now },
    { starts_at: '2026-10-05T12:00:00Z' },
    { status: 'inactive' },
    { starts_at: 'invalid' },
  ]) {
    const result = report([{ ...grant, ...changes }])
    assert.equal(result.proposed.includes('wg.manage:finance'), false)
    assert.equal(result.grants[0].disposition, 'inactive_or_outside_validity')
  }
})
test('shadow membership gates cannot grant authority to Network, expired or suspended accounts', () => {
  for (const changes of [
    { membership_track: 'network' },
    { membership_status: 'expired' },
    { membership_status: 'terminated' },
    { hub_access_status: 'suspended' },
    { constituency_work_status: 'pending_onboarding' },
  ]) {
    const result = report([grant], changes)
    assert.equal(result.proposed.includes('wg.manage:finance'), false)
    assert.equal(result.grants[0].disposition, 'membership_ineligible')
  }
})

test('shadow diagnostics expose overlapping lifecycle and appointment issues without changing precedence or access', () => {
  const changes = {
    constituency_work_status: 'pending_onboarding',
    membership_status: 'registered',
    email: 'private-contact@example.invalid',
  }
  const result = report(
    [{ ...grant, ends_at: null, evidence_present: false, assigned_by: null }],
    changes,
  )
  assert.equal(result.grants[0].disposition, 'membership_ineligible')
  assert.deepEqual(result.membershipEligibility, {
    eligible: false,
    issues: ['constituency_work_not_active', 'membership_status_not_eligible'],
  })
  assert.deepEqual(result.grants[0].issues, [
    'missing_validity_end',
    'constituency_work_not_active',
    'membership_status_not_eligible',
    'appointment_evidence_missing',
    'appointing_actor_missing',
  ])
  const evidenced = report([grant], changes)
  assert.deepEqual(result.current, evidenced.current)
  assert.deepEqual(result.proposed, evidenced.proposed)
  assert.ok(result.current.includes('wg.manage:finance'))
  assert.equal(result.proposed.includes('wg.manage:finance'), false)
  assert.equal(result.authoritative, false)
  assert.equal(result.cutoverSupported, false)
  assert.equal(JSON.stringify(result).includes('private-contact'), false)
})

test('shadow diagnostics distinguish invalid dates, future starts, expiry and account gates', () => {
  for (const [changes, issue] of [
    [{ starts_at: 'invalid' }, 'assignment_start_invalid'],
    [{ starts_at: '2026-10-05T12:00:00Z' }, 'assignment_not_started'],
    [{ ends_at: 'invalid' }, 'assignment_end_invalid'],
    [{ ends_at: now }, 'assignment_expired'],
    [{ status: 'inactive' }, 'assignment_not_active'],
  ]) {
    const result = report([{ ...grant, ...changes }])
    assert.ok(result.grants[0].issues.includes(issue))
    assert.equal(result.grants[0].disposition, 'inactive_or_outside_validity')
    assert.equal(result.proposed.includes('wg.manage:finance'), false)
  }
  const blocked = report([grant], {
    membership_track: 'network',
    hub_access_status: 'suspended',
  })
  assert.deepEqual(blocked.membershipEligibility.issues, [
    'membership_track_not_constituency_work',
    'hub_access_not_active',
  ])
  assert.equal(
    report([grant], { membership_status: 'renewal_due' }).membershipEligibility
      .eligible,
    true,
  )
})
test('unknown roles, substitutes and nonexistent scope references require review', () => {
  for (const role of ['substitute', 'delegate', 'owner', 'constructor']) {
    const result = report([{ ...grant, role }])
    assert.equal(result.grants[0].disposition, 'unmapped_role')
    assert.equal(result.proposed.includes('wg.manage:finance'), false)
  }
  for (const changes of [
    { scope_id: 'does-not-exist' },
    { scope_type: 'body', scope_id: 'does-not-exist', role: 'member' },
    {
      scope_type: 'negotiation_project',
      scope_id: 'project',
      role: 'reviewer',
    },
  ])
    assert.equal(
      report([{ ...grant, ...changes }]).grants[0].disposition,
      'invalid_or_unverified_scope',
    )
})
test('duplicate scope grants do not duplicate participation or imply votes', () => {
  const result = report([
    { ...grant, scope_type: 'body', role: 'member' },
    { ...grant, id: 'other-grant', scope_type: 'body', role: 'coordinator' },
  ])
  assert.equal(
    result.proposed.filter((cap) => cap === 'operational.participate:finance')
      .length,
    1,
  )
  assert.ok(result.proposed.includes('operational.manage:finance'))
  assert.equal(
    result.proposed.some((cap) => /vote|endorse|transmit/.test(cap)),
    false,
  )
})
test('shadow technical administration has no implicit publishing or constituency mandate', () => {
  const result = report([], { role: 'admin' })
  assert.ok(result.proposed.includes('accounts.manage'))
  assert.ok(result.lost.includes('content.publish'))
  assert.ok(result.lost.includes('intelligence.contacts.read'))
  assert.ok(
    result.blockers.includes(
      'operator_recovery_requires_technical_privilege_separation',
    ),
  )
})
test('shadow CLI requires an explicit target and rejects cutover or write options', () => {
  for (const args of [
    [],
    ['--account', 'invalid'],
    ['--all', '--account', randomUUID()],
    ['--all', '--apply'],
    ['--all', '--cutover'],
  ])
    assert.throws(() => parseShadowArgs(args))
  assert.equal(parseShadowArgs(['--all']).all, true)
  assert.equal(
    parseShadowArgs([
      '--account',
      randomUUID(),
      '--output',
      'local-report.json',
    ]).output,
    'local-report.json',
  )
})

test(
  'PostgreSQL shadow report is read-only, redacts source text and preserves active access',
  {
    skip: process.env.TEST_DATABASE_URL
      ? false
      : 'TEST_DATABASE_URL is not set',
  },
  async (t) => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
    const { getPool } = await import('../server/lib/db.js')
    const { getAccessProfile } = await import('../server/lib/access.js')
    const pool = getPool(),
      id = randomUUID()
    const trackId = randomUUID(),
      projectId = randomUUID()
    t.after(async () => {
      await pool.query(
        'DELETE FROM negotiation_submission_projects WHERE id=$1',
        [projectId],
      )
      await pool.query('DELETE FROM negotiation_tracks WHERE id=$1', [trackId])
      await pool.query('DELETE FROM hub_accounts WHERE id=$1', [id])
      await pool.end()
    })
    await pool.query(
      `INSERT INTO hub_accounts(id,email,password_hash,password_salt,name,entity_type,membership_track,country,membership_policy_version,member_status,hub_access_status,membership_status,constituency_work_status,email_verified_at)
    VALUES($1,$2,'synthetic-hash','synthetic-salt','Synthetic','individual','constituency_work','Kenya','test','verified','active','active','active',now())`,
      [id, `${id}@example.invalid`],
    )
    await pool.query(
      `INSERT INTO account_assignments(account_id,scope_type,scope_id,role,assigned_by,appointment_evidence,ends_at)
    VALUES($1,'working_group','finance','contact',$1,$2,now()+interval '1 day')`,
      [id, 'Synthetic private appointment text secret-marker@example.invalid'],
    )
    const before = await getAccessProfile({ id, role: 'member' })
    const beforeRows = (
      await pool.query(
        'SELECT * FROM account_assignments WHERE account_id=$1',
        [id],
      )
    ).rows
    const client = await pool.connect()
    await client.query('BEGIN READ ONLY')
    try {
      await assert.rejects(
        client.query("UPDATE hub_accounts SET role='admin' WHERE id=$1", [id]),
        (error) => error.code === '25006',
      )
    } finally {
      await client.query('ROLLBACK')
      client.release()
    }
    const result = await authorityShadowReport(
      pool,
      parseShadowArgs(['--account', id]),
    )
    assert.equal(result.accounts[0].grants[0].disposition, 'candidate')
    assert.equal(result.accounts[0].negotiationAssignmentScopes, 'excluded')
    assert.ok(
      result.accounts[0].blockers.includes(
        'negotiation_assignment_schema_excludes_scopes',
      ),
    )
    assert.equal(JSON.stringify(result).includes('secret-marker'), false)
    assert.equal(JSON.stringify(result).includes('password_hash'), false)
    assert.deepEqual(
      result.accounts[0].current,
      before.capabilities.slice().sort(),
    )
    assert.deepEqual(await getAccessProfile({ id, role: 'member' }), before)
    const { loadAuthorityShadowReport } =
      await import('../server/modules/authority/shadowRepository.ts')
    const sourceClient = await pool.connect()
    try {
      await sourceClient.query('BEGIN READ ONLY')
      const matched = await loadAuthorityShadowReport(
        sourceClient,
        id,
        new Date(),
        {
          mandates: [
            {
              email: `  ${id.toUpperCase()}@EXAMPLE.INVALID  `,
              kind: 'wg_contact',
              wgSlug: 'finance',
            },
          ],
          operatorIds: new Set(),
        },
      )
      assert.equal(matched.connector.gate, 'not_on_roster') // role remains member
      assert.equal(JSON.stringify(matched).includes('@'), false)
      const noMatch = await loadAuthorityShadowReport(
        sourceClient,
        id,
        new Date(),
        { mandates: [], operatorIds: new Set() },
      )
      assert.notEqual(matched.snapshotId, noMatch.snapshotId)
    } finally {
      await sourceClient.query('ROLLBACK')
      sourceClient.release()
    }
    await pool.query(
      "INSERT INTO negotiation_tracks(id,slug,topic) VALUES($1,$2,'Private track content marker')",
      [trackId, `synthetic-${trackId}`],
    )
    await pool.query(
      `INSERT INTO negotiation_submission_projects(id,track_id,title,purpose,is_initiative,created_by)
      VALUES($1,$2,'Private project content marker','Private purpose',true,$3)`,
      [projectId, trackId, id],
    )
    const { inventoryNegotiationReferences } =
      await import('../server/modules/authority/negotiationShadowRepository.ts')
    const scopes = [
      {
        ...grant,
        scope_type: 'negotiation_track',
        scope_id: trackId,
        role: 'reviewer',
      },
      {
        ...grant,
        scope_type: 'negotiation_project',
        scope_id: projectId,
        role: 'reviewer',
      },
    ]
    await inventoryNegotiationReferences(pool, scopes)
    assert.ok(scopes.every((row) => row.scope_reference === 'exists'))
    assert.equal(JSON.stringify(scopes).includes('Private project'), false)
    assert.equal(JSON.stringify(scopes).includes('Private track'), false)
    await pool.query(
      'DELETE FROM negotiation_submission_projects WHERE id=$1',
      [projectId],
    )
    await inventoryNegotiationReferences(pool, scopes)
    assert.equal(scopes[1].scope_reference, 'missing')
    assert.deepEqual(
      (
        await pool.query(
          'SELECT * FROM account_assignments WHERE account_id=$1',
          [id],
        )
      ).rows,
      beforeRows,
    )
    assert.equal(
      (await pool.query('SELECT role FROM hub_accounts WHERE id=$1', [id]))
        .rows[0].role,
      'member',
    )
    const packet = createAuthorityReviewPacket(result.accounts[0])
    assert.equal(packet.fingerprintCoverage, 'complete')
    const directory = mkdtempSync(path.join(tmpdir(), 'hub-authority-review-'))
    t.after(() => {
      const target = path.resolve(directory)
      assert.ok(target.startsWith(path.resolve(tmpdir()) + path.sep))
      assert.ok(path.basename(target).startsWith('hub-authority-review-'))
      rmSync(target, { recursive: true, force: true })
    })
    const reviewPath = path.join(directory, 'synthetic-review.json')
    const syntheticReview = {
      ...packet.reviewTemplate,
      reviewerReference: 'synthetic-test-reviewer',
      decisions: packet.items.map((item) => ({
        itemId: item.id,
        decision: ['blocker', 'coverage'].includes(item.kind)
          ? 'acknowledged_unresolved'
          : 'needs_evidence',
        rationale: 'Synthetic test record, not an actual approval.',
        evidenceReferences: ['synthetic-test-source'],
      })),
    }
    writeFileSync(reviewPath, JSON.stringify(syntheticReview))
    const runCheck = () =>
      spawnSync(
        process.execPath,
        [
          '--import',
          'tsx',
          'scripts/admin/authority-shadow.mjs',
          '--account',
          id,
          '--review',
          reviewPath,
        ],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            AUTHORITY_SHADOW_DATABASE_URL: process.env.TEST_DATABASE_URL,
          },
          timeout: 15000,
          windowsHide: true,
        },
      )
    const checked = runCheck()
    assert.equal(checked.status, 0, checked.stderr)
    assert.equal(JSON.parse(checked.stdout).reviewAssessment.status, 'recorded')
    const bundle = JSON.parse(checked.stdout).reviewBundle
    assert.equal(bundle.summary.accounts, 1)
    assert.equal(bundle.accounts[0].packetId, packet.packetId)
    assert.equal(bundle.cutoverSupported, false)
    // Detect evidence edits even if the writer fails to advance updated_at.
    await pool.query(
      'UPDATE account_assignments SET appointment_evidence=$2 WHERE account_id=$1',
      [id, 'Different synthetic appointment evidence'],
    )
    const refreshed = await authorityShadowReport(
      pool,
      parseShadowArgs(['--account', id]),
    )
    const freshPacket = createAuthorityReviewPacket(refreshed.accounts[0])
    assert.notEqual(freshPacket.snapshotId, packet.snapshotId)
    assert.equal(
      checkAuthorityReview(packet.reviewTemplate, freshPacket).status,
      'stale',
    )
    const staleCheck = runCheck()
    assert.equal(staleCheck.status, 2, staleCheck.stderr)
    assert.equal(JSON.parse(staleCheck.stdout).reviewAssessment.status, 'stale')
    assert.notEqual(
      JSON.parse(staleCheck.stdout).reviewBundle.bundleId,
      bundle.bundleId,
    )
    assert.deepEqual(await getAccessProfile({ id, role: 'member' }), before)
    await assert.rejects(
      authorityShadowReport(pool, parseShadowArgs(['--account', randomUUID()])),
      /Account not found/,
    )
    // Portal seats are a separate scope source, not constituency mandates.
    const seatId = randomUUID()
    await pool.query(
      `INSERT INTO ngo_seats(id,org_account_id,member_account_id,email,seat_role,status,accepted_at,invite_token)
      VALUES($1,$2,$2,$3,'representative','active',now(),'private-seat-token')`,
      [seatId, id, `${id}-private-seat@example.invalid`],
    )
    const seatReport = (
      await authorityShadowReport(pool, parseShadowArgs(['--account', id]))
    ).accounts[0]
    assert.equal(seatReport.organizationCoverage, 'loaded')
    assert.equal(seatReport.fingerprintCoverage, 'complete')
    assert.ok(seatReport.current.includes(`ngo.requests.write:${id}`))
    assert.equal(
      seatReport.proposed.includes(`ngo.requests.write:${id}`),
      false,
    )
    assert.equal(JSON.stringify(seatReport).includes('private-seat'), false)
    const { resolveOrgContext } = await import('../server/lib/lifecycle.js')
    assert.equal(
      (await resolveOrgContext({ id, role: 'member' })).seatRole,
      'representative',
    )
    const seatPacket = createAuthorityReviewPacket(seatReport)
    await pool.query("UPDATE ngo_seats SET seat_role='viewer' WHERE id=$1", [
      seatId,
    ])
    const changedSeat = (
      await authorityShadowReport(pool, parseShadowArgs(['--account', id]))
    ).accounts[0]
    assert.equal(
      checkAuthorityReview(
        seatPacket.reviewTemplate,
        createAuthorityReviewPacket(changedSeat),
      ).status,
      'stale',
    )
    assert.equal(
      changedSeat.current.includes(`ngo.requests.write:${id}`),
      false,
    )
    assert.deepEqual(await getAccessProfile({ id, role: 'member' }), before)
  },
)
