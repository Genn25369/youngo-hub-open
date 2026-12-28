// Load the verified YOUNGO membership list into the Hub (constituency_members).
//
//   LIST_FILE=/path/constituency-recipients.csv \
//   REMOVALS_FILE=/path/verified-list-removals.csv \
//   BATCH=verified-20261216 [EXPECT_CURRENT=6906] [APPLY=1] \
//   node --import tsx scripts/admin/import-verified-members.mjs
//
// Dry run unless APPLY=1. Needs DATABASE_URL (operator access); the files stay
// on the server and are never committed. Prints counts only, no addresses.
import { readFileSync } from 'node:fs'
import { getPool } from '../../server/lib/db.js'
import { recordAudit } from '../../server/lib/audit.js'
import {
  applyVerifiedImport,
  planVerifiedImport,
} from '../../server/lib/verifiedMembersImport.js'

const listFile = process.env.LIST_FILE
const removalsFile = process.env.REMOVALS_FILE
const batch = process.env.BATCH
const expect = process.env.EXPECT_CURRENT
  ? Number(process.env.EXPECT_CURRENT)
  : null
if (!listFile || !batch) throw new Error('Set LIST_FILE and BATCH.')
const plan = planVerifiedImport({
  listCsv: readFileSync(listFile, 'utf8'),
  removalsCsv: removalsFile ? readFileSync(removalsFile, 'utf8') : '',
})
console.log(JSON.stringify({ plan: plan.counts, errors: plan.errors.length }))
if (plan.errors.length) {
  for (const e of plan.errors.slice(0, 20)) console.error(e)
  process.exit(1)
}
if (expect !== null && plan.counts.current !== expect) {
  console.error(
    `Expected ${expect} current members, plan gives ${plan.counts.current}.`,
  )
  process.exit(1)
}
if (process.env.APPLY !== '1') {
  console.log('Dry run. Set APPLY=1 to write.')
  process.exit(0)
}
const pool = getPool()
if (!pool) throw new Error('DATABASE_URL is required.')
const client = await pool.connect()
try {
  await client.query('BEGIN')
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtext('import-verified-members'))",
  )
  const result = await applyVerifiedImport(client, plan, { batch })
  await recordAudit({
    client,
    actorId: null,
    action: 'membership.verified_list_import',
    targetType: 'constituency_members',
    targetId: batch,
    after: { ...plan.counts, ...result },
    reason: 'Verified membership list loaded into the Hub (operator script)',
  })
  await client.query('COMMIT')
  console.log(JSON.stringify({ applied: result }))
} catch (error) {
  await client.query('ROLLBACK').catch(() => {})
  throw error
} finally {
  client.release()
  await pool.end()
}
