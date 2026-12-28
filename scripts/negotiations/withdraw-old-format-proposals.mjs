#!/usr/bin/env node
// Go-live step: withdraw old-format negotiations digest proposals that are
// still waiting for review, so reviewers only see the new four-section
// briefings. PREPARED, NOT RUN. Dry run unless --apply is given.
//
//   node --import tsx scripts/negotiations/withdraw-old-format-proposals.mjs          # dry run
//   node --import tsx scripts/negotiations/withdraw-old-format-proposals.mjs --apply  # withdraw
//
// Only proposals in state "proposed" from the negotiations-digest service that
// are not in the new format are withdrawn (state "stale"). Accepted, applied
// and new-format proposals are not touched. Sends no notifications.
import { getPool } from '../../server/lib/db.js'

const apply = process.argv.includes('--apply')
const pool = getPool()
const where = `
  proposer_service = 'negotiations-digest'
  AND state = 'proposed'
  AND COALESCE(payload->>'format', '') <> 'wg-negotiation-briefing-v2'`
try {
  const { rows } = await pool.query(
    `SELECT id, wg_slug, payload->>'reportingPeriod' AS period, created_at
       FROM collective_candidates WHERE ${where} ORDER BY wg_slug, created_at`,
  )
  console.log(
    JSON.stringify(
      {
        mode: apply ? 'apply' : 'dry-run',
        count: rows.length,
        candidates: rows,
      },
      null,
      2,
    ),
  )
  if (apply && rows.length) {
    const updated = await pool.query(
      `UPDATE collective_candidates
          SET state = 'stale', withdrawn_reason = 'old-format proposal withdrawn at go-live of the new briefing format'
        WHERE ${where}`,
    )
    console.log(JSON.stringify({ withdrawn: updated.rowCount }))
  }
} finally {
  await pool?.end()
}
