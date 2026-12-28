import {
  readFileSync,
  statSync,
  writeFileSync,
  openSync,
  closeSync,
} from 'node:fs'
import { pathToFileURL } from 'node:url'
import pg from 'pg'
import { databaseSsl } from '../../server/lib/db.js'
import { runAuthorityOperation } from '../../server/modules/authority/operations.ts'

export function parseAuthorityOperationArgs(args) {
  const result = {}
  for (let i = 0; i < args.length; i += 2) {
    const option = args[i]
    if (
      !['--input', '--output'].includes(option) ||
      Object.hasOwn(result, option.slice(2)) ||
      !args[i + 1] ||
      args[i + 1].startsWith('--')
    )
      throw new Error('Use exactly --input PATH --output NEW_PATH.')
    result[option.slice(2)] = args[i + 1]
  }
  if (!result.input || !result.output)
    throw new Error('Input and private output paths are required.')
  return result
}

async function main() {
  const options = parseAuthorityOperationArgs(process.argv.slice(2))
  const url = process.env.AUTHORITY_OPERATIONS_DATABASE_URL
  const token = process.env.AUTHORITY_OPERATOR_TOKEN
  const instanceId = process.env.AUTHORITY_INSTANCE_ID
  if (
    process.env.ENABLE_AUTHORITY_OPERATIONS !== 'true' ||
    !url ||
    !token ||
    !instanceId
  )
    throw new Error('Explicit offline authority configuration is required.')
  if (statSync(options.input).size > 1_048_576)
    throw new Error('Operation input exceeds 1 MiB.')
  const input = JSON.parse(readFileSync(options.input, 'utf8'))
  // Reserve an exclusive private output before mutation. An existing artifact
  // cannot cause a successful operation followed by an overwrite failure.
  const output = openSync(options.output, 'wx', 0o600)
  const pool = new pg.Pool({
    connectionString: url,
    ssl: databaseSsl(url),
    max: 1,
  })
  try {
    const result = await runAuthorityOperation(
      pool,
      { token, instanceId },
      input,
    )
    writeFileSync(output, JSON.stringify(result, null, 2) + '\n', {
      encoding: 'utf8',
      mode: 0o600,
    })
    if (result.status === 'expired') process.exitCode = 2
  } finally {
    closeSync(output)
    await pool.end()
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(() => {
    // Never echo database errors, credentials, environment or input contents.
    console.error(
      'Offline authority operation failed. Check private configuration, scope, freshness and output. Retry a committed operation only with its original idempotency key.',
    )
    process.exitCode = 1
  })
