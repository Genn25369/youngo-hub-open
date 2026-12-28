import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  existsSync,
  writeFileSync,
  readFileSync,
  rmSync,
  readdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import pg from 'pg'
import { createHash } from 'node:crypto'
import { testDatabaseUrl } from '../scripts/ci/runtime.mjs'
import {
  rehearseAuthority,
  parseAuthorityRehearsalArgs,
} from '../scripts/admin/authority-rehearsal.mjs'

test('authority rehearsal rejects implicit/live databases and ambiguous output before resources', async () => {
  for (const env of [
    {},
    { DATABASE_URL: 'postgres://localhost/youngo_test' },
    { TEST_DATABASE_URL: 'postgres://production/youngo_test' },
    { TEST_DATABASE_URL: 'postgres://localhost/youngo' },
    { TEST_DATABASE_URL: 'postgres://localhost/youngo_test?host=production' },
  ])
    await assert.rejects(rehearseAuthority(env), /TEST_DATABASE_URL|loopback/)
  assert.deepEqual(parseAuthorityRehearsalArgs(['--output', 'private.json']), {
    output: 'private.json',
  })
  for (const args of [
    [],
    ['--output'],
    ['--output', 'a', '--output', 'b'],
    ['--all'],
    ['--output', '--all'],
  ])
    assert.throws(() => parseAuthorityRehearsalArgs(args))
})

test(
  'PostgreSQL operator rehearsal uses separate CLI processes and preserves private artifacts and fixture isolation',
  { skip: !process.env.TEST_DATABASE_URL && 'TEST_DATABASE_URL is not set' },
  async () => {
    const pool = new pg.Pool({ connectionString: testDatabaseUrl() })
    const directory = mkdtempSync(
      path.join(tmpdir(), 'youngo-authority-rehearsal-test-'),
    )
    try {
      const count = async () =>
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM hub_accounts WHERE name='Synthetic authority backup actor'",
          )
        ).rows[0].n
      const baseline = await count()
      const output = path.join(directory, 'report.json')
      writeFileSync(output, 'preserved-human-review')
      const command = () =>
        spawnSync(
          process.execPath,
          [
            '--import',
            'tsx',
            'scripts/admin/authority-rehearsal.mjs',
            '--output',
            output,
          ],
          {
            env: { ...process.env, TEST_DATABASE_URL: testDatabaseUrl() },
            encoding: 'utf8',
            windowsHide: true,
          },
        )
      const refused = command()
      assert.equal(refused.status, 1)
      assert.equal(readFileSync(output, 'utf8'), 'preserved-human-review')
      assert.equal(await count(), baseline)
      const newOutput = path.join(directory, 'fresh.json')
      const ran = spawnSync(
        process.execPath,
        [
          '--import',
          'tsx',
          'scripts/admin/authority-rehearsal.mjs',
          '--output',
          newOutput,
        ],
        {
          env: { ...process.env, TEST_DATABASE_URL: testDatabaseUrl() },
          encoding: 'utf8',
          windowsHide: true,
        },
      )
      assert.equal(ran.status, 0)
      assert.equal(ran.stdout, '')
      assert.equal(ran.stderr, '')
      assert.equal(existsSync(newOutput), true)
      const report = JSON.parse(readFileSync(newOutput, 'utf8'))
      assert.equal(report.mode, 'synthetic_operator_rehearsal')
      assert.equal(report.status, 'passed')
      assert.equal(report.releaseApproved, false)
      assert.equal(report.cutoverSupported, false)
      assert.equal(report.stagingRehearsalPerformed, false)
      assert.equal(report.realProvisioningPerformed, false)
      assert.equal(report.fixtureCleanupVerified, true)
      assert.equal(report.checks.length, 13)
      assert.ok(
        report.checks.some(
          (item) =>
            item.id === 'non_string_review_decision_denied_without_approval',
        ),
      )
      assert.ok(report.checks.every((item) => item.status === 'passed'))
      assert.match(report.implementationDigest, /^[a-f0-9]{64}$/)
      assert.match(report.reportId, /^[a-f0-9]{64}$/)
      const serialized = JSON.stringify(report)
      assert.equal(/authority_[a-f0-9]{64}/.test(serialized), false)
      assert.equal(serialized.includes('@example.invalid'), false)
      assert.equal(serialized.includes('postgres://'), false)
      assert.equal(await count(), baseline)
      const { reportId, ...binding } = report
      assert.equal(
        createHash('sha256').update(JSON.stringify(binding)).digest('hex'),
        reportId,
      )
      const blockedPath = path.join(directory, 'disabled-guard.json')
      try {
        await pool.query(
          'ALTER TABLE authority_recovery_plans DISABLE TRIGGER authority_recovery_immutability',
        )
        const blocked = spawnSync(
          process.execPath,
          [
            '--import',
            'tsx',
            'scripts/admin/authority-rehearsal.mjs',
            '--output',
            blockedPath,
          ],
          {
            env: { ...process.env, TEST_DATABASE_URL: testDatabaseUrl() },
            encoding: 'utf8',
            windowsHide: true,
          },
        )
        assert.equal(blocked.status, 1)
        assert.equal(await count(), baseline)
        assert.equal(readFileSync(blockedPath, 'utf8'), '')
      } finally {
        await pool.query(
          'ALTER TABLE authority_recovery_plans ENABLE TRIGGER authority_recovery_immutability',
        )
      }
      const temporaryDirectories = () =>
        readdirSync(tmpdir())
          .filter((name) => name.startsWith('youngo-authority-cli-rehearsal-'))
          .sort()
      const beforeFailure = temporaryDirectories()
      await assert.rejects(
        rehearseAuthority({
          ...process.env,
          TEST_DATABASE_URL: testDatabaseUrl(),
          NODE_OPTIONS: '--synthetic-invalid-node-option',
        }),
        /Synthetic CLI operation/,
      )
      assert.equal(await count(), baseline)
      assert.deepEqual(temporaryDirectories(), beforeFailure)
    } finally {
      await pool.end()
      rmSync(directory, { recursive: true, force: true })
    }
  },
)
