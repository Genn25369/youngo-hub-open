#!/usr/bin/env node
// Issue, list and revoke scoped tokens for agents that submit WG briefings.
//
//   node --import tsx scripts/negotiations/briefing-agent-token.mjs issue --agent <name> [--wg adaptation,finance] [--expires-days 180] --out <file>
//   node --import tsx scripts/negotiations/briefing-agent-token.mjs list
//   node --import tsx scripts/negotiations/briefing-agent-token.mjs revoke (--id <uuid> | --agent <name>) [--reason text]
//
// The secret is written only to --out (mode 0600) and never printed.
import { writeFileSync } from 'node:fs'
import { getPool } from '../../server/lib/db.js'
import {
  issueBriefingToken,
  listBriefingTokens,
  revokeBriefingTokens,
} from '../../server/lib/briefingAgentTokens.js'

function arg(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 ? process.argv[i + 1] : null
}

const command = process.argv[2]
try {
  if (command === 'issue') {
    const out = arg('out')
    if (!out) throw new Error('--out <file> is required for the secret.')
    const wg = arg('wg')
    const { token, secret } = await issueBriefingToken({
      agentName: arg('agent'),
      wgSlugs: wg ? wg.split(',').map((s) => s.trim()) : null,
      expiresDays: arg('expires-days'),
      createdBy: process.env.USER || null,
    })
    writeFileSync(out, `${secret}\n`, { mode: 0o600 })
    console.log(
      JSON.stringify({ issued: { ...token, secretFile: out } }, null, 2),
    )
  } else if (command === 'list') {
    console.log(JSON.stringify(await listBriefingTokens(), null, 2))
  } else if (command === 'revoke') {
    const rows = await revokeBriefingTokens({
      id: arg('id'),
      agentName: arg('agent'),
      reason: arg('reason') || 'revoked',
    })
    console.log(JSON.stringify({ revoked: rows }, null, 2))
  } else {
    console.error('Use: issue | list | revoke')
    process.exitCode = 2
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await getPool()?.end()
}
