#!/usr/bin/env node
// Cited research pack for WG negotiation briefings, for agents.
//
//   node --import tsx scripts/negotiations/research-pack.mjs --wg adaptation[,just-transition] --out <dir> [--since 2026-11-01] [--no-web]
//
// Reads the Negotiations MCP (NEGOTIATIONS_MCP_TOKEN_FILE), publisher feeds and
// pages, Google News, and Tavily when TAVILY_API_KEY_FILE or TAVILY_API_KEY is
// set. Failed sources are listed in the pack's log and are not fatal.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { buildResearchPack } from '../../server/lib/briefing/researchPack.js'

function arg(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 ? process.argv[i + 1] : null
}

const wgs = String(arg('wg') || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
const out = arg('out') || '.'
if (!wgs.length) {
  console.error('--wg <slug[,slug]> is required')
  process.exit(2)
}
mkdirSync(out, { recursive: true })
for (const wgSlug of wgs) {
  const pack = await buildResearchPack({
    wgSlug,
    since: arg('since') || '2026-11-01',
    web: !process.argv.includes('--no-web'),
  })
  const file = path.join(out, `${wgSlug}-research-pack.json`)
  writeFileSync(file, `${JSON.stringify(pack, null, 2)}\n`)
  console.log(
    JSON.stringify({
      wgSlug,
      file,
      documents: pack.official.documents.length,
      youthMentions: pack.official.youthMentions.length,
      publishers: pack.publishers.map((p) => `${p.id}:${p.items.length}`),
      news: pack.news.length,
      webSearch: pack.webSearch.length,
      log: pack.log.map((l) => `${l.source} => ${l.status}`),
    }),
  )
}
