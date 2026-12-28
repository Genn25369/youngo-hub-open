import { writeFileSync, readFileSync, statSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import pg from 'pg'
import { databaseSsl } from '../../server/lib/db.js'
import { getAuthorityShadowReport } from '../../server/lib/access.js'
import {
  createAuthorityReviewPacket,
  checkAuthorityReview,
} from '../../server/modules/authority/review.ts'
import { createAuthorityReviewBundle } from '../../server/modules/authority/reviewBundle.ts'

export function parseShadowArgs(args) {
  const options = { all: false, account: null, output: null, review: null }
  const seen = new Set()
  for (let i = 0; i < args.length; i++) {
    const option = args[i]
    if (seen.has(option)) throw new Error('Duplicate shadow report option.')
    seen.add(option)
    if (option === '--all') options.all = true
    else if (
      ['--account', '--output', '--review'].includes(option) &&
      args[i + 1] &&
      !args[i + 1].startsWith('--')
    ) {
      options[option.slice(2)] = args[++i]
    } else
      throw new Error(
        'Use --account UUID or --all, with optional --output PATH and --review PATH (single account only).',
      )
  }
  if (options.all === Boolean(options.account))
    throw new Error('Choose exactly one of --account UUID and --all.')
  if (options.review && !options.account)
    throw new Error('--review requires one explicit --account UUID.')
  if (
    options.account &&
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(options.account)
  )
    throw new Error('Invalid account UUID.')
  return options
}

export async function authorityShadowReport(pool, options) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    await client.query("SET LOCAL statement_timeout='30s'")
    const {
      rows: [clock],
    } = await client.query('SELECT now() AS evaluated_at')
    const { rows: accounts } = await client.query(
      'SELECT id FROM hub_accounts WHERE ($1::uuid IS NULL OR id=$1) ORDER BY id',
      [options.account],
    )
    if (options.account && !accounts.length)
      throw new Error('Account not found.')
    const reports = []
    for (const account of accounts)
      reports.push(
        await getAuthorityShadowReport(client, account.id, clock.evaluated_at),
      )
    await client.query('COMMIT')
    return {
      mode: 'shadow',
      authoritative: false,
      evaluatedAt: clock.evaluated_at.toISOString(),
      accounts: reports,
      summary: {
        accounts: reports.length,
        accountsWithDifferences: reports.filter(
          (r) => r.gained.length || r.lost.length,
        ).length,
        gained: reports.reduce((n, r) => n + r.gained.length, 0),
        lost: reports.reduce((n, r) => n + r.lost.length, 0),
      },
    }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

async function main() {
  const options = parseShadowArgs(process.argv.slice(2))
  const url = process.env.AUTHORITY_SHADOW_DATABASE_URL
  if (!url)
    throw new Error(
      'Set AUTHORITY_SHADOW_DATABASE_URL explicitly to the source database. Use a read-only database role.',
    )
  const pool = new pg.Pool({
    connectionString: url,
    ssl: databaseSsl(url),
    max: 1,
  })
  try {
    const report = await authorityShadowReport(pool, options)
    const reviewPackets = report.accounts.map(createAuthorityReviewPacket)
    let reviewAssessment
    if (options.review) {
      if (statSync(options.review).size > 1_048_576)
        throw new Error('Review file exceeds 1 MiB.')
      reviewAssessment = checkAuthorityReview(
        JSON.parse(readFileSync(options.review, 'utf8')),
        reviewPackets[0],
      )
      if (reviewAssessment.status !== 'recorded') process.exitCode = 2
    }
    const json =
      JSON.stringify(
        {
          ...report,
          reviewPackets,
          reviewBundle: createAuthorityReviewBundle(report.accounts),
          ...(reviewAssessment ? { reviewAssessment } : {}),
        },
        null,
        2,
      ) + '\n'
    // Refuse to overwrite an existing review artifact.
    if (options.output)
      writeFileSync(options.output, json, {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600,
      })
    else process.stdout.write(json)
  } finally {
    await pool.end()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(() => {
    console.error(
      'Authority shadow report failed. Check arguments, database access and output path; no permissions were changed.',
    )
    process.exitCode = 1
  })
