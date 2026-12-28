import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, openSync, closeSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import pg from 'pg'
import { testDatabaseUrl } from '../ci/runtime.mjs'
import { seedAuthorityBackup } from '../ci/authority-backup.mjs'

const execute = promisify(execFile)
const root = fileURLToPath(new URL('../../', import.meta.url))
const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')
export function parseAuthorityRehearsalArgs(args) {
  if (
    args.length !== 2 ||
    args[0] !== '--output' ||
    !args[1] ||
    args[1].startsWith('--')
  )
    throw new Error('Use exactly --output NEW_PRIVATE_PATH.')
  return { output: args[1] }
}
function implementationEvidence() {
  const files = [
    'migrations/045_authority_operations.sql',
    'server/lib/access.js',
    'server/lib/audit.js',
    'server/modules/authority/operationAuthority.ts',
    'server/modules/authority/operations.ts',
    'server/modules/authority/review.ts',
    'server/modules/authority/recoveryPlan.ts',
    'scripts/admin/authority-operations.mjs',
    'scripts/admin/authority-rehearsal.mjs',
    'scripts/ci/authority-backup.mjs',
  ]
  const digests = files.map((file) => ({
    file,
    sha256: createHash('sha256')
      .update(readFileSync(path.join(root, file)))
      .digest('hex'),
  }))
  return { files: digests, implementationDigest: hash(digests) }
}

export async function rehearseAuthority(env = process.env) {
  // Guard before connecting, creating files or provisioning even synthetic
  // actors. This command cannot accept a staging/live or implicit database.
  const url = testDatabaseUrl(env)
  const implementation = implementationEvidence()
  const pool = new pg.Pool({ connectionString: url, max: 3 })
  let fixture, temporary
  try {
    const { rowCount } = await pool.query(
      "SELECT 1 FROM schema_migrations WHERE name='045_authority_operations.sql'",
    )
    assert.equal(
      rowCount,
      1,
      'Migrate the disposable database before rehearsal.',
    )
    const required = {
      authority_credential_version: 'authority_operator_credentials',
      authority_operation_grant_version: 'authority_operation_grants',
      authority_technical_grant_version: 'authority_technical_grants',
      authority_incident_version: 'authority_incidents',
      authority_recovery_immutability: 'authority_recovery_plans',
      authority_verified_review_immutability: 'authority_verified_reviews',
      authority_replay_immutability: 'authority_operation_replays',
    }
    const { rows } = await pool.query(
      "SELECT t.tgname,c.relname,t.tgenabled FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND t.tgname=ANY($1::text[])",
      [Object.keys(required)],
    )
    assert.equal(
      rows.length,
      Object.keys(required).length,
      'Authority schema guards must be installed.',
    )
    assert.ok(
      rows.every(
        (row) =>
          required[row.tgname] === row.relname &&
          ['O', 'A'].includes(row.tgenabled),
      ),
      'Authority schema guards must be enabled.',
    )
    temporary = await mkdtemp(
      path.join(tmpdir(), 'youngo-authority-cli-rehearsal-'),
    )
    fixture = await seedAuthorityBackup(pool)
    const command = async (actor, input, expectFailure = false) => {
      const name = randomUUID()
      const requestPath = path.join(temporary, `${name}.request.json`)
      const responsePath = path.join(temporary, `${name}.result.json`)
      writeFileSync(requestPath, JSON.stringify(input), {
        mode: 0o600,
        flag: 'wx',
      })
      const childEnv = {
        ...env,
        ENABLE_AUTHORITY_OPERATIONS: 'true',
        AUTHORITY_OPERATIONS_DATABASE_URL: url,
        AUTHORITY_INSTANCE_ID: actor.instanceId,
        AUTHORITY_OPERATOR_TOKEN: actor.token,
      }
      let result
      try {
        result = await execute(
          process.execPath,
          [
            '--import',
            'tsx',
            'scripts/admin/authority-operations.mjs',
            '--input',
            requestPath,
            '--output',
            responsePath,
          ],
          {
            cwd: root,
            env: childEnv,
            windowsHide: true,
            timeout: 30000,
            maxBuffer: 1024 * 1024,
          },
        )
      } catch (error) {
        // Child errors contain their complete environment/arguments on some
        // runtimes. Assess bounded output only; never return the error object.
        if (
          !expectFailure ||
          error.code !== 1 ||
          error.stdout !== '' ||
          !error.stderr?.includes('Offline authority operation failed.') ||
          error.stderr.includes(actor.token)
        )
          // eslint-disable-next-line preserve-caught-error -- A subprocess cause can expose private credentials or request data.
          throw new Error(
            'Synthetic CLI operation failed its expected boundary.',
          )
        return null
      }
      if (expectFailure || result.stdout !== '' || result.stderr !== '')
        throw new Error('Synthetic CLI operation failed its expected boundary.')
      const serialized = readFileSync(responsePath, 'utf8')
      if (serialized.includes(actor.token))
        throw new Error('Synthetic CLI output leaked its credential.')
      return JSON.parse(serialized)
    }
    const checks = [
      { id: 'migration_and_schema_guards_installed', status: 'passed' },
      ...(await fixture.rehearseCLI(command)),
    ]
    await fixture.cleanup()
    assert.equal(
      await fixture.verifyCleanup(),
      true,
      'Synthetic fixtures must be removed.',
    )
    assert.deepEqual(
      implementationEvidence(),
      implementation,
      'Implementation files changed during rehearsal.',
    )
    const {
      rows: [version],
    } = await pool.query(
      "SELECT current_setting('server_version_num')::int AS postgres",
    )
    const report = {
      schemaVersion: 'authority-operator-rehearsal-v1',
      mode: 'synthetic_operator_rehearsal',
      status: 'passed',
      evaluatedAt: new Date().toISOString(),
      ...implementation,
      runtime: { node: process.version, postgres: version.postgres },
      checks,
      fixtureCleanupVerified: true,
      releaseApproved: false,
      cutoverSupported: false,
      realProvisioningPerformed: false,
      stagingRehearsalPerformed: false,
      pendingGates: [
        'independent_implementation_and_mapping_review',
        'real_human_identity_and_scoped_credential_provisioning',
        'staging_lockout_rehearsal',
      ],
      verificationCaveat:
        'Synthetic mechanism evidence only. This report verifies no real appointing authority, provisions no real operator, and authorizes no release or permission cutover.',
    }
    return { ...report, reportId: hash(report) }
  } finally {
    try {
      await fixture?.cleanup()
    } finally {
      await pool.end()
      if (temporary) {
        const resolved = path.resolve(temporary)
        assert.equal(path.dirname(resolved), path.resolve(tmpdir()))
        assert.ok(
          path.basename(resolved).startsWith('youngo-authority-cli-rehearsal-'),
        )
        await rm(resolved, { recursive: true, force: true })
      }
    }
  }
}
async function main() {
  const { output } = parseAuthorityRehearsalArgs(process.argv.slice(2))
  testDatabaseUrl()
  const handle = openSync(output, 'wx', 0o600)
  try {
    writeFileSync(
      handle,
      JSON.stringify(await rehearseAuthority(), null, 2) + '\n',
      { encoding: 'utf8' },
    )
  } finally {
    closeSync(handle)
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(() => {
    console.error(
      'Synthetic authority rehearsal failed. Check the explicit disposable loopback database, migrations, CLI boundaries and new private output path; no release approval was recorded.',
    )
    process.exitCode = 1
  })
