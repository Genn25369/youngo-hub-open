import { spawnSync } from 'node:child_process'
import { testDatabaseUrl } from './runtime.mjs'

const databaseUrl = testDatabaseUrl()
const result = spawnSync(process.execPath, ['scripts/database/migrate.js'], {
  cwd: new URL('../../', import.meta.url),
  stdio: 'inherit',
  windowsHide: true,
  env: { ...process.env, DATABASE_URL: databaseUrl, NODE_ENV: 'test' },
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
