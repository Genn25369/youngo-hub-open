import assert from 'node:assert/strict'
import { randomUUID, createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import pg from 'pg'
import { testDatabaseUrl } from './runtime.mjs'
import { seedAuthorityBackup } from './authority-backup.mjs'

const execute = promisify(execFile)
const root = fileURLToPath(new URL('../../', import.meta.url))
const identifier = (value) => `"${value.replaceAll('"', '""')}"`

async function snapshot(pool) {
  const result = { tables: {}, sequences: {} }
  const tables = await pool.query(
    "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
  )
  for (const { tablename } of tables.rows) {
    const { rows } = await pool.query(
      `SELECT row_to_json(t) AS row FROM public.${identifier(tablename)} t`,
    )
    result.tables[tablename] = {
      count: rows.length,
      digest: createHash('sha256')
        .update(
          rows
            .map(({ row }) => JSON.stringify(row))
            .sort()
            .join('\n'),
        )
        .digest('hex'),
    }
  }
  const sequences = await pool.query(
    "SELECT sequencename FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename",
  )
  for (const { sequencename } of sequences.rows) {
    result.sequences[sequencename] = (
      await pool.query(
        `SELECT last_value,is_called FROM public.${identifier(sequencename)}`,
      )
    ).rows[0]
  }
  return result
}

async function command(binary, args, env, phase) {
  try {
    await execute(binary, args, {
      cwd: root,
      env,
      windowsHide: true,
      timeout: 120000,
      maxBuffer: 1024 * 1024,
    })
  } catch {
    // Tool diagnostics can include connection credentials or source records.
    throw new Error(
      `${phase} failed. Check the local tools and disposable database.`,
    )
  }
}

export async function rehearseBackup(env = process.env) {
  const sourceUrl = new URL(testDatabaseUrl(env))
  const database = sourceUrl.pathname.slice(1)
  const restoredName = `youngo_test_restore${randomUUID().replaceAll('-', '')}`
  const restoredUrl = new URL(sourceUrl)
  restoredUrl.pathname = `/${restoredName}`
  testDatabaseUrl({ TEST_DATABASE_URL: restoredUrl.toString() })
  const controlUrl = new URL(sourceUrl)
  controlUrl.pathname = '/postgres'
  const control = new pg.Pool({ connectionString: controlUrl.toString() })
  const source = new pg.Pool({
    connectionString: sourceUrl.toString(),
    options: '-c timezone=UTC',
  })
  let restored,
    temporary,
    authorityFixture,
    created = false
  try {
    authorityFixture = await seedAuthorityBackup(source)
    const before = await snapshot(source)
    temporary = await mkdtemp(
      path.join(os.tmpdir(), 'youngo-backup-rehearsal-'),
    )
    const archive = path.join(temporary, 'synthetic.dump')
    const childEnv = Object.fromEntries(
      Object.entries(env).filter(
        ([key]) => !key.toUpperCase().startsWith('PG'),
      ),
    )
    childEnv.PGPASSWORD = decodeURIComponent(sourceUrl.password)
    const connectionArgs = [
      '--host',
      sourceUrl.hostname.replace(/^\[|\]$/g, ''),
      '--port',
      sourceUrl.port || '5432',
      '--username',
      decodeURIComponent(sourceUrl.username) || 'postgres',
      '--no-password',
    ]
    await command(
      env.PG_DUMP || 'pg_dump',
      [
        ...connectionArgs,
        '--dbname',
        database,
        '--format=custom',
        '--no-owner',
        '--no-acl',
        '--file',
        archive,
      ],
      childEnv,
      'Backup',
    )
    await control.query(`CREATE DATABASE ${identifier(restoredName)}`)
    created = true
    await command(
      env.PG_RESTORE || 'pg_restore',
      [
        ...connectionArgs,
        '--dbname',
        restoredName,
        '--no-owner',
        '--no-acl',
        '--exit-on-error',
        archive,
      ],
      childEnv,
      'Restore',
    )
    restored = new pg.Pool({
      connectionString: restoredUrl.toString(),
      options: '-c timezone=UTC',
    })
    assert.deepEqual(
      await snapshot(restored),
      before,
      'Restored rows, identifiers and sequence positions must match the backup.',
    )
    // A restore is only useful if it accepts the current migration ledger and
    // serves the production application. External delivery remains disabled.
    const applicationEnv = { ...env, TEST_DATABASE_URL: restoredUrl.toString() }
    delete applicationEnv.DATABASE_URL
    await command(
      process.execPath,
      ['scripts/ci/migrate-test.mjs'],
      applicationEnv,
      'Restored migration replay',
    )
    assert.deepEqual(
      await snapshot(restored),
      before,
      'Migration replay must preserve restored history.',
    )
    await authorityFixture.verify(restored)
    await command(
      process.execPath,
      ['scripts/ci/smoke.mjs'],
      applicationEnv,
      'Restored production smoke',
    )
    return {
      result: 'backup_restore_replay_and_smoke_passed',
      authorityRecovery:
        'review_source_versions_exact_application_and_idempotency_restored',
      tables: Object.fromEntries(
        Object.entries(before.tables).map(([name, value]) => [
          name,
          value.count,
        ]),
      ),
      sequences: Object.keys(before.sequences).length,
    }
  } finally {
    await restored?.end()
    try {
      await authorityFixture?.cleanup()
    } finally {
      await source.end()
      try {
        // Never delete the source or an existing destination. Only this run's
        // successfully created, independently named loopback database is removed.
        if (created)
          await control.query(
            `DROP DATABASE ${identifier(restoredName)} WITH (FORCE)`,
          )
      } finally {
        await control.end()
        if (temporary) {
          const resolved = path.resolve(temporary)
          assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()))
          assert.ok(
            path.basename(resolved).startsWith('youngo-backup-rehearsal-'),
          )
          await rm(resolved, { recursive: true, force: true })
        }
      }
    }
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    console.log(JSON.stringify(await rehearseBackup(), null, 2))
  } catch (error) {
    // Keep assertions' row hashes and any driver connection details private.
    console.error(
      error.message.startsWith('Use a loopback') ||
        error.message.startsWith('TEST_DATABASE_URL')
        ? error.message
        : 'Backup rehearsal failed; no release approval was recorded.',
    )
    process.exitCode = 1
  }
}
