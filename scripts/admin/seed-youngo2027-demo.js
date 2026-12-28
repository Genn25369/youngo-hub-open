// Load (or with --clear, remove) the YOUNGO 2027 Council preview demo rows.
// Usage: DATABASE_URL=... npm run seed-youngo2027-demo [-- --clear]
// Demo rows are marked is_demo and never touch real input. Admins can do the
// same from the Admin tab on /2027, which also writes the audit log.
import { getPool } from '../../server/lib/db.js'
import { loadCycle, seedDemoData } from '../../server/lib/youngo2027.js'

const pool = getPool()
if (!pool) {
  console.error('DATABASE_URL is required.')
  process.exit(1)
}
try {
  const cycle = await loadCycle(pool)
  if (process.argv.includes('--clear')) {
    for (const sql of [
      'DELETE FROM consult_inputs WHERE cycle_id=$1 AND is_demo',
      'DELETE FROM consult_comments c USING consult_proposals p WHERE c.proposal_id=p.id AND p.cycle_id=$1 AND c.is_demo',
      'DELETE FROM consult_proposals WHERE cycle_id=$1 AND is_demo',
      'DELETE FROM consult_calls WHERE cycle_id=$1 AND is_demo',
    ])
      await pool.query(sql, [cycle.id])
    console.log('YOUNGO 2027 demo data cleared.')
  } else {
    console.log(
      'YOUNGO 2027 demo data loaded:',
      await seedDemoData(pool, cycle.id),
    )
  }
} finally {
  await pool.end()
}
