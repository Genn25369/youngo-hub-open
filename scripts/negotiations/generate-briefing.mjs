// Generates structured WG negotiation briefings (Introduction, Last session,
// Next session, What the WG should do) from the Negotiations MCP and web
// research.
//
//   node --import tsx scripts/negotiations/generate-briefing.mjs \
//     --wg adaptation,just-transition --out /tmp/briefings [--propose]
//
// Without --propose nothing is written to the database. --propose stores each
// briefing as a review candidate (state "proposed") and sends no notification.
// --fixture <dir> replays saved MCP responses instead of calling the MCP.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import {
  generateBriefing,
  proposeBriefing,
} from '../../server/lib/briefing/generate.js'
import { briefingToMarkdown } from '../../server/lib/briefing/compose.js'
import { getPool } from '../../server/lib/db.js'

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : fallback
}

const groups = String(arg('wg', 'adaptation,just-transition')).split(',')
const out = arg('out', 'briefings-out')
const fixtureDir = arg('fixture')
const propose = process.argv.includes('--propose')
mkdirSync(out, { recursive: true })

function fixtureMcp(dir) {
  const read = (file) =>
    existsSync(path.join(dir, file))
      ? JSON.parse(readFileSync(path.join(dir, file), 'utf8'))
      : { items: [] }
  const trackFile = (track) => String(track).replace(/ /g, '_')
  return {
    async callTool(name, args = {}) {
      if ((args.offset || 0) > 0) return { items: [], nextOffset: null }
      if (name === 'list_documents') {
        const items = []
        for (const line of readFileSync(
          path.join(dir, `${trackFile(args.track)}-all.jsonl`),
          'utf8',
        ).split('\n'))
          if (line.trim()) items.push(...(JSON.parse(line).items || []))
        return { items, nextOffset: null }
      }
      if (name === 'list_youth_mentions')
        return read(`${trackFile(args.track)}-youth-${args.standing}.json`)
      if (name === 'search_publisher_signals') return read('signals.json')
      throw new Error(`fixture: unexpected tool ${name}`)
    },
  }
}

const mcp = fixtureDir ? fixtureMcp(fixtureDir) : null
for (const wgSlug of groups) {
  const { briefing } = await generateBriefing({ wgSlug, mcp })
  writeFileSync(
    path.join(out, `${wgSlug}.json`),
    `${JSON.stringify(briefing, null, 2)}\n`,
  )
  writeFileSync(
    path.join(out, `${wgSlug}.md`),
    briefingToMarkdown(briefing, {
      status:
        'Sample generated for review. Not published. Waiting for working-group review.',
    }),
  )
  let proposed = null
  if (propose) proposed = await proposeBriefing({ wgSlug, briefing })
  console.log(
    JSON.stringify({
      wgSlug,
      sections: briefing.sections.map((s) => s.id),
      sources: briefing.sources.length,
      research: briefing.research,
      proposed,
    }),
  )
}
const pool = getPool()
if (pool) await pool.end()
