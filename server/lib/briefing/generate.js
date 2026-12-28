// Generates structured WG negotiation briefings and proposes them for review.
// Reads the Negotiations MCP (read-only tools) and web research, composes the
// four-section briefing and stores it as a collective-brain candidate proposed
// by the service. Nothing is published until reviewers accept and apply it.
import { getPool } from '../db.js'
import {
  addServiceSourceVersion,
  proposeServiceUpdate,
  registerServiceSource,
} from '../collectiveBrain.js'
import { createNegotiationsMcpClient } from '../negotiationsMcp.js'
import { isPrivateDocument, DIGEST_SERVICE } from '../negotiationDigest.js'
import { PROFILES, profileFor } from './profiles.js'
import { researchTrack } from './webResearch.js'
import { BRIEFING_FORMAT, briefingText, composeBriefing } from './compose.js'

export const BRIEFING_SERVICE = DIGEST_SERVICE

async function paginate(fetchPage, pageSize, maxPages = 20) {
  const items = []
  let offset = 0
  for (let page = 0; page < maxPages; page += 1) {
    const result = await fetchPage(offset, pageSize)
    const batch = result?.items || result?.documents || []
    items.push(...batch)
    const next = result?.nextOffset
    if (next == null || next <= offset || !batch.length) break
    offset = next
  }
  return items
}

function contextQuote(mention) {
  const c = mention.context
  if (!c) return mention.text || ''
  return `${c.before || ''}${c.match || mention.term || ''}${c.after || ''}`
    .replace(/\s+/g, ' ')
    .trim()
}

export async function collectMcpEvidence(mcp, profile) {
  const documents = []
  const youth = []
  for (const track of profile.sourceTracks) {
    const docs = await paginate(
      (offset, limit) =>
        mcp.callTool('list_documents', { track, offset, limit }),
      50,
    )
    documents.push(...docs.filter((doc) => !isPrivateDocument(doc)))
    for (const standing of ['adopted-operative', 'adopted-other', 'draft']) {
      const mentions = await paginate(
        (offset, limit) =>
          mcp.callTool('list_youth_mentions', {
            track,
            standing,
            offset,
            limit,
          }),
        100,
        5,
      )
      for (const m of mentions) {
        if (isPrivateDocument(m)) continue
        youth.push({
          topic: m.topic,
          symbol: m.symbol,
          title: m.title,
          versionId: m.versionId,
          quote: contextQuote(m),
          clippedBefore: Boolean(m.context?.clippedBefore),
          clippedAfter: Boolean(m.context?.clippedAfter),
          standing: m.standing,
          documentStatus: m.documentStatus,
          url: m.sourceUrl,
        })
      }
    }
  }
  // Prefer adopted mentions, one per document.
  const seen = new Set()
  const keptQuotes = []
  const adoptedSymbols = profile.adoptedSymbols || []
  const isAdopted = (m) =>
    String(m.standing).startsWith('adopted') ||
    adoptedSymbols.some((sym) => String(m.symbol || '').includes(sym))
  // Latest draft version first within a document family, so the wording
  // closest to the outcome is the one quoted.
  const versionNo = (m) =>
    Number((String(m.symbol || '').match(/\.(\d+)$/) || [])[1] || 0)
  const ranked = youth
    .sort(
      (a, b) =>
        (isAdopted(a) ? 0 : 1) - (isAdopted(b) ? 0 : 1) ||
        versionNo(b) - versionNo(a),
    )
    .filter((m) => {
      const key = m.symbol || m.versionId
      // Near-identical wording repeated across draft versions counts once.
      const words =
        String(m.quote || '')
          .toLowerCase()
          .match(/[a-z]+/g) || []
      const phrase = words.slice(0, 12).join(' ')
      const norm = words.join(' ')
      const repeated = keptQuotes.some(
        (q) => phrase && (q.includes(phrase) || norm.includes(q.slice(0, 60))),
      )
      if (seen.has(key) || repeated) return false
      seen.add(key)
      keptQuotes.push(norm)
      return true
    })
  // Only texts from the last session (2026 SB65/COP31/CMA8), so older
  // decisions are not presented as "from the session".
  const sessionYouth = ranked.filter((m) =>
    /2026|COP\s*31|CMA\s*8|SB\s*65|SBSTA65|SBI65/i.test(
      `${m.symbol || ''} ${m.title || ''}`,
    ),
  )
  return { documents, youth: sessionYouth }
}

export async function collectNews(mcp, profile, web, since) {
  const signals = await mcp
    .callTool('search_publisher_signals', { limit: 20 })
    .catch(() => ({ items: [] }))
  const items = []
  for (const s of signals.items || []) {
    if (!profile.newsTerms.test(s.title || '')) continue
    if ((String(s.published || '').slice(0, 10) || '') < since) continue
    items.push({
      title: s.title,
      publisher: s.publisher,
      url: s.url,
      published: String(s.published || '').slice(0, 10),
    })
  }
  for (const n of web?.news || []) {
    const date = n.published ? new Date(n.published) : null
    items.push({
      title: n.title.replace(/ - [^-]+$/, ''),
      publisher: n.publisher || 'News',
      url: n.url,
      published:
        date && !Number.isNaN(date.getTime())
          ? date.toISOString().slice(0, 10)
          : '',
    })
  }
  const seen = new Set()
  return items
    .sort((a, b) => String(b.published).localeCompare(String(a.published)))
    .filter((item) => {
      const key = item.title.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

export async function generateBriefing({
  wgSlug,
  mcp = null,
  env = process.env,
  fetchImpl = globalThis.fetch,
  web = true,
  now = new Date(),
  since = '2026-11-20',
}) {
  const profile = profileFor(wgSlug)
  if (!profile) throw new Error(`No briefing profile for ${wgSlug}.`)
  const client = mcp || createNegotiationsMcpClient({ env })
  const mcpEvidence = await collectMcpEvidence(client, profile)
  const research = web
    ? await researchTrack({ profile, env, fetchImpl, since })
    : { news: [], log: [{ source: 'web', status: 'skipped' }] }
  const news = await collectNews(client, profile, research, since)
  const briefing = composeBriefing({
    profile,
    evidence: {
      documents: mcpEvidence.documents,
      youth: mcpEvidence.youth,
      news,
      webLog: research.log,
    },
    now,
  })
  return { briefing, evidence: { ...mcpEvidence, news, research } }
}

async function latestBriefingId(pool, wgSlug) {
  const { rows } = await pool.query(
    `SELECT id FROM collective_briefings WHERE wg_slug = $1
      ORDER BY version_number DESC LIMIT 1`,
    [wgSlug],
  )
  return rows[0]?.id || null
}

async function briefingSource(pool, wgSlug, profile) {
  const { rows } = await pool.query(
    `SELECT id FROM collective_sources
      WHERE wg_slug = $1 AND service_name = $2 AND status = 'active'
      ORDER BY created_at LIMIT 1`,
    [wgSlug, BRIEFING_SERVICE],
  )
  if (rows[0]) return rows[0].id
  const created = await registerServiceSource({
    wgSlug,
    title: `Negotiations briefing: ${profile.wgName}`,
    audience: 'public',
    serviceName: BRIEFING_SERVICE,
  })
  return created.sourceId
}

/**
 * Stores a generated briefing as a review candidate. Does not notify anyone
 * unless notify is true (off by default for staging).
 */
export async function proposeBriefing({ wgSlug, briefing, period }) {
  const pool = getPool()
  const profile = profileFor(wgSlug)
  const body = briefingText(briefing)
  const sourceId = await briefingSource(pool, wgSlug, profile)
  const paragraphs = []
  for (const section of briefing.sections) {
    for (const p of section.paragraphs || []) paragraphs.push(p.text)
    for (const a of section.actions || [])
      paragraphs.push(`${a.title}. ${a.detail}`)
  }
  const version = await addServiceSourceVersion({
    sourceId,
    wgSlug,
    title: `${briefing.title} (${briefing.generatedAt.slice(0, 10)})`,
    body,
    passages: paragraphs.map((text, i) => ({
      locator: `p${i + 1}`,
      excerpt: text,
    })),
    serviceName: BRIEFING_SERVICE,
  })
  const passageFor = new Map(version.passages.map((p) => [p.excerpt, p.id]))
  const claims = []
  for (const section of briefing.sections) {
    const field =
      section.id === 'introduction'
        ? 'priorities'
        : section.id === 'last_session'
          ? 'progress'
          : 'next_steps'
    for (const p of section.paragraphs || [])
      claims.push({
        field,
        text: p.text.slice(0, 2000),
        caveat: `${section.title}. Sources: ${p.cites.map((n) => `[${n}]`).join('') || 'background'}`,
        passageId: passageFor.get(p.text),
      })
    for (const a of section.actions || []) {
      const text = `${a.title}. ${a.detail}`
      claims.push({
        field: 'next_steps',
        text: text.slice(0, 2000),
        caveat: `${section.title} (${a.dueLabel}). Sources: ${a.cites.map((n) => `[${n}]`).join('') || 'background'}`,
        passageId: passageFor.get(text),
      })
    }
  }
  const base = await latestBriefingId(pool, wgSlug)
  const proposal = await proposeServiceUpdate({
    wgSlug,
    baseVersionId: base,
    reportingPeriod: period || briefing.title,
    claims: claims.slice(0, 20),
    serviceName: BRIEFING_SERVICE,
    idempotencyKey: `${BRIEFING_FORMAT}:${wgSlug}:${briefing.generatedAt}`,
  })
  await pool.query(
    `UPDATE collective_candidates
        SET payload = payload || jsonb_build_object('format', $2::text, 'briefing', $3::jsonb)
      WHERE id = $1`,
    [proposal.candidateId, BRIEFING_FORMAT, JSON.stringify(briefing)],
  )
  return proposal
}

export { PROFILES }
