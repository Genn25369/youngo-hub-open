// Runs the Negotiations MCP digest once, now, regardless of the weekly
// schedule. Proposes review candidates only; nothing is published.
//   node --import tsx scripts/negotiations/run-digest.mjs [--dry-check]
import {
  runNegotiationDigest,
  digestEnabled,
} from '../../server/lib/negotiationDigest.js'
import { negotiationsMcpConfigured } from '../../server/lib/negotiationsMcp.js'
import { getPool } from '../../server/lib/db.js'

const pool = getPool()
if (!pool) {
  console.error('DATABASE_URL is required.')
  process.exit(2)
}
if (!negotiationsMcpConfigured()) {
  console.error('NEGOTIATIONS_MCP_TOKEN_FILE is not readable.')
  process.exit(2)
}
if (process.argv.includes('--dry-check')) {
  console.log(JSON.stringify({ configured: true, scheduled: digestEnabled() }))
  await pool.end()
  process.exit(0)
}
try {
  const result = await runNegotiationDigest({ trigger: 'manual' })
  console.log(JSON.stringify(result, null, 2))
} finally {
  await pool.end()
}
