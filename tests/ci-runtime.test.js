import test from 'node:test'
import assert from 'node:assert/strict'
import { testDatabaseUrl } from '../scripts/ci/runtime.mjs'
import { rehearseBackup } from '../scripts/ci/backup-rehearsal.mjs'

test('backup rehearsal rejects live or implicit sources before creating resources', async () => {
  for (const env of [
    {},
    { DATABASE_URL: 'postgres://production/youngo' },
    { TEST_DATABASE_URL: 'postgres://db.railway.internal/youngo_test' },
    { TEST_DATABASE_URL: 'postgres://localhost/youngo' },
  ])
    await assert.rejects(
      () => rehearseBackup(env),
      /TEST_DATABASE_URL|loopback/,
    )
})

test('integration provisioning only accepts explicit disposable loopback databases', () => {
  for (const env of [
    {},
    { DATABASE_URL: 'postgres://localhost/youngo_ci' },
    { TEST_DATABASE_URL: 'postgres://db.railway.internal/youngo_ci' },
    { TEST_DATABASE_URL: 'postgres://localhost/youngo' },
    { TEST_DATABASE_URL: 'https://localhost/youngo_ci' },
    { TEST_DATABASE_URL: 'postgres://localhost/youngo_ci?host=production' },
  ])
    assert.throws(() => testDatabaseUrl(env))
  for (const name of [
    'youngo_ci',
    'youngo_test',
    'youngo_browser',
    'youngo_smoke_123',
  ]) {
    const url = `postgres://postgres@127.0.0.1:55440/${name}`
    assert.equal(testDatabaseUrl({ TEST_DATABASE_URL: url }), url)
  }
})
