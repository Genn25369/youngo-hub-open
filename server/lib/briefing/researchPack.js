// Cited research pack for one working group's negotiation briefing.
//
// Collects, for agents that write the briefings:
//  - official texts and youth mentions from the Negotiations MCP;
//  - publisher feeds and pages (UN News, Carbon Brief, CAN International,
//    LDC Climate Change, IIED, WRI, Climate Analytics, ENB/IISD, Climate Home
//    News, Third World Network, ODI);
//  - Google News searches, including site: searches for publishers whose own
//    sites block automated requests;
//  - Tavily web search, when TAVILY_API_KEY_FILE or TAVILY_API_KEY is set.
// Every source is best-effort: a failure is logged in `log` and never fatal.
import {
  createNegotiationsMcpClient,
  negotiationsMcpConfigured,
} from '../negotiationsMcp.js'
import { isPrivateDocument } from '../negotiationDigest.js'
import { negotiationTrackFor } from './tracks.js'
import { htmlToText, parseRss } from './webResearch.js'

const UA =
  'Mozilla/5.0 (compatible; YOUNGO-Hub-briefing/1.0; +https://www.youngohub.org)'
const MAX_BYTES = 2_000_000

export const PUBLISHER_SOURCES = Object.freeze([
  {
    id: 'un-news',
    name: 'UN News, climate',
    type: 'news',
    urls: [
      'https://news.un.org/feed/subscribe/en/news/topic/climate-change/feed/rss.xml',
    ],
    newsSite: 'news.un.org',
  },
  {
    id: 'carbon-brief',
    name: 'Carbon Brief',
    type: 'analysis',
    urls: ['https://www.carbonbrief.org/feed/'],
    newsSite: 'carbonbrief.org',
  },
  {
    id: 'can-international',
    name: 'Climate Action Network International',
    type: 'analysis',
    urls: ['https://climatenetwork.org/feed/'],
    newsSite: 'climatenetwork.org',
  },
  {
    id: 'ldc-climate',
    name: 'LDC Climate Change',
    type: 'analysis',
    urls: ['https://www.ldc-climate.org/feed'],
    newsSite: 'ldc-climate.org',
  },
  {
    id: 'iied',
    name: 'IIED',
    type: 'analysis',
    urls: ['https://www.iied.org/climate-change'],
    newsSite: 'iied.org',
  },
  {
    id: 'wri',
    name: 'World Resources Institute',
    type: 'analysis',
    urls: ['https://www.wri.org/climate'],
    newsSite: 'wri.org',
  },
  {
    id: 'climate-analytics',
    name: 'Climate Analytics',
    type: 'analysis',
    urls: ['https://climateanalytics.org/publications'],
    newsSite: 'climateanalytics.org',
  },
  {
    id: 'enb',
    name: 'Earth Negotiations Bulletin (IISD)',
    type: 'analysis',
    urls: [
      'https://enb.iisd.org/antalya-un-climate-change-conference-cop31-summary',
      'https://www.iisd.org/rss.xml',
    ],
    newsSite: 'iisd.org',
  },
  {
    id: 'climate-home',
    name: 'Climate Home News',
    type: 'news',
    urls: ['https://www.climatechangenews.com/feed/'],
    newsSite: 'climatechangenews.com',
  },
  {
    id: 'twn',
    name: 'Third World Network climate updates',
    type: 'analysis',
    urls: ['https://www.twn.my/'],
    newsSite: 'twn.my',
  },
  {
    id: 'odi',
    name: 'ODI Global',
    type: 'analysis',
    urls: ['https://odi.org/en/topics/climate/'],
    newsSite: 'odi.org',
  },
  {
    id: 'unfccc-news',
    name: 'UNFCCC news',
    type: 'official_unfccc',
    urls: ['https://unfccc.int/news'],
    newsSite: 'unfccc.int',
  },
])

function looksBlocked(status, text) {
  if (status === 403 || status === 429 || status === 503) return true
  return /just a moment|cf-chl|incapsula|captcha|browser check/i.test(
    String(text).slice(0, 3000),
  )
}

async function get(url, fetchImpl, timeoutMs = 20_000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, {
      headers: { 'User-Agent': UA, Accept: '*/*' },
      redirect: 'follow',
      signal: controller.signal,
    })
    const raw = await response.text()
    const body = raw.length > MAX_BYTES ? raw.slice(0, MAX_BYTES) : raw
    if (!response.ok || looksBlocked(response.status, body))
      return { ok: false, status: response.status, reason: 'blocked_or_error' }
    return { ok: true, status: response.status, body }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      reason: error?.name === 'AbortError' ? 'timeout' : 'network',
    }
  } finally {
    clearTimeout(timer)
  }
}

function isoDate(value) {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

function termRegex(track) {
  const escaped = track.searchTerms.map((t) =>
    t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  )
  return new RegExp(escaped.join('|'), 'i')
}

function sentences(text, terms, limit = 4) {
  const parts = String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length > 60 && s.length < 500)
  return [...new Set(parts.filter((s) => terms.test(s)))].slice(0, limit)
}

function linksFromHtml(html, base) {
  const out = []
  const re = /<a\s[^>]*href="([^"#]+)"[^>]*>([\s\S]*?)<\/a>/gi
  let m
  while ((m = re.exec(html))) {
    const title = htmlToText(m[2]).replace(/\s+/g, ' ').trim()
    if (title.length < 25 || title.length > 220) continue
    let url
    try {
      url = new URL(m[1], base).toString()
    } catch {
      continue
    }
    out.push({ title, url })
  }
  return out
}

async function googleNews(query, fetchImpl) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-GB&gl=GB&ceid=GB:en`
  const res = await get(url, fetchImpl)
  if (!res.ok) return { ...res, items: [] }
  return { ...res, items: parseRss(res.body) }
}

export async function readTavilyKey(env = process.env) {
  if (env.TAVILY_API_KEY) return String(env.TAVILY_API_KEY).trim()
  if (!env.TAVILY_API_KEY_FILE) return ''
  try {
    const { readFileSync } = await import('node:fs')
    const raw = readFileSync(env.TAVILY_API_KEY_FILE, 'utf8')
    // Accept either a bare key or a KEY=value env file.
    const line = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'))
    if (!line) return ''
    const match = /^(?:export\s+)?TAVILY_API_KEY\s*=\s*(.*)$/.exec(line)
    return (match ? match[1] : line).replace(/^["']|["']$/g, '').trim()
  } catch {
    return ''
  }
}

async function tavily(query, { env, fetchImpl }) {
  const key = await readTavilyKey(env)
  if (!key) return { status: 'not_configured', results: [] }
  try {
    const response = await fetchImpl('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        query,
        max_results: 10,
        search_depth: 'advanced',
        topic: 'general',
      }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) return { status: `http_${response.status}`, results: [] }
    const data = await response.json()
    return {
      status: 'ok',
      results: (data.results || []).map((r) => ({
        title: r.title,
        url: r.url,
        snippet: String(r.content || '')
          .replace(/\s+/g, ' ')
          .slice(0, 600),
        published: isoDate(r.published_date),
      })),
    }
  } catch {
    return { status: 'network', results: [] }
  }
}

async function mcpEvidence(mcp, track, log) {
  const documents = []
  const youth = []
  for (const name of track.mcpTracks) {
    try {
      let offset = 0
      for (let page = 0; page < 10; page += 1) {
        const result = await mcp.callTool('list_documents', {
          track: name,
          offset,
          limit: 50,
        })
        const batch = result?.items || result?.documents || []
        const titleFilter = track.mcpTitleFilters?.[name]
        const keep = titleFilter ? new RegExp(titleFilter, 'i') : null
        documents.push(
          ...batch.filter(
            (d) =>
              !isPrivateDocument(d) &&
              (!keep ||
                keep.test(`${d.title || ''} ${d.documentSymbol || ''}`)),
          ),
        )
        if (result?.nextOffset == null || !batch.length) break
        offset = result.nextOffset
      }
      log.push({ source: `Negotiations MCP documents (${name})`, status: 'ok' })
    } catch (error) {
      log.push({
        source: `Negotiations MCP documents (${name})`,
        status: 'error',
        detail: String(error?.code || error?.message || '').slice(0, 80),
      })
    }
    for (const standing of ['adopted-operative', 'adopted-other', 'draft']) {
      try {
        const result = await mcp.callTool('list_youth_mentions', {
          track: name,
          standing,
          offset: 0,
          limit: 100,
        })
        for (const m of result?.items || []) {
          if (isPrivateDocument(m)) continue
          const label = `${m.symbol || ''} ${m.title || ''}`
          if (!/2026|COP\s*31|CMA\s*8|SB\s*65|SBSTA65|SBI65/i.test(label))
            continue
          const c = m.context || {}
          youth.push({
            topic: m.topic,
            title: m.title,
            symbol: m.symbol,
            standing: m.standing || standing,
            url: m.sourceUrl,
            quote: `${c.before || ''}${c.match || ''}${c.after || ''}`
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 500),
          })
        }
      } catch (error) {
        log.push({
          source: `Negotiations MCP youth mentions (${name}, ${standing})`,
          status: 'error',
          detail: String(error?.code || error?.message || '').slice(0, 80),
        })
      }
    }
  }
  const session = documents.filter((d) =>
    /2026|COP\s*31|CMA\s*8|SB\s*65/i.test(
      `${d.documentSymbol || d.symbol || ''} ${d.title || ''} ${d.publicationTime || ''}`,
    ),
  )
  return {
    documents: session.slice(0, 80).map((d) => ({
      title: d.title,
      symbol: d.documentSymbol || d.symbol || null,
      status: d.documentStatus || null,
      published: isoDate(d.publicationTime),
      url: d.sourceUrl || null,
      type: 'mcp',
    })),
    youthMentions: youth.slice(0, 40),
  }
}

/**
 * Builds the research pack. Options: wgSlug, since (YYYY-MM-DD), env,
 * fetchImpl, mcp (optional client), web (default true).
 */
export async function buildResearchPack({
  wgSlug,
  since = '2026-11-01',
  env = process.env,
  fetchImpl = globalThis.fetch,
  mcp = null,
  web = true,
}) {
  const track = negotiationTrackFor(wgSlug)
  if (!track)
    throw Object.assign(new Error(`No negotiation track for ${wgSlug}.`), {
      status: 404,
      code: 'unknown_group',
    })
  const log = []
  const terms = termRegex(track)
  const topic = track.searchTerms[0]

  let official = { documents: [], youthMentions: [] }
  let client = mcp
  if (!client && negotiationsMcpConfigured(env)) {
    try {
      client = createNegotiationsMcpClient({ env })
    } catch {
      client = null
    }
  }
  if (client) official = await mcpEvidence(client, track, log)
  else log.push({ source: 'Negotiations MCP', status: 'not_configured' })

  const publishers = []
  const news = []
  let tavilyResult = { status: 'skipped', results: [] }
  if (web) {
    for (const source of PUBLISHER_SOURCES) {
      const found = []
      let direct = null
      for (const url of source.urls) {
        const res = await get(url, fetchImpl)
        direct = direct || res
        if (!res.ok) {
          log.push({
            source: `${source.name}: ${url}`,
            status: res.reason,
            http: res.status,
          })
          continue
        }
        const isFeed = /<(rss|feed)[\s>]/i.test(res.body.slice(0, 2000))
        const items = isFeed
          ? parseRss(res.body).map((i) => ({
              title: i.title,
              url: i.url,
              published: isoDate(i.published),
            }))
          : linksFromHtml(res.body, url)
        const matching = items.filter((i) => terms.test(i.title))
        const excerpts = sentences(htmlToText(res.body), terms)
        found.push(
          ...matching.map((i) => ({ ...i, via: 'publisher site or feed' })),
        )
        if (excerpts.length)
          found.push({ title: source.name, url, excerpts, via: 'page text' })
        log.push({
          source: `${source.name}: ${url}`,
          status: 'ok',
          http: res.status,
          matches: matching.length,
        })
        if (matching.length) break
      }
      if (!found.some((f) => f.title && f.via === 'publisher site or feed')) {
        // Fallback: Google News restricted to the publisher's site.
        const q = `site:${source.newsSite} ${topic} COP31`
        const gn = await googleNews(q, fetchImpl)
        log.push({
          source: `${source.name}: Google News "${q}"`,
          status: gn.ok ? 'ok' : gn.reason,
          http: gn.status,
          matches: gn.items.length,
        })
        found.push(
          ...gn.items.slice(0, 8).map((i) => ({
            title: i.title,
            url: i.url,
            published: isoDate(i.published),
            via: 'Google News (publisher site search)',
          })),
        )
      }
      publishers.push({
        id: source.id,
        name: source.name,
        type: source.type,
        items: found.slice(0, 10),
      })
    }

    for (const q of [
      `COP31 ${topic}`,
      `${topic} SB66 2027`,
      `${topic} submission 2027 UNFCCC`,
    ]) {
      const gn = await googleNews(q, fetchImpl)
      const items = gn.items
        .filter((i) => {
          const d = isoDate(i.published)
          return !d || d >= since
        })
        .slice(0, 10)
      log.push({
        source: `Google News "${q}"`,
        status: gn.ok ? 'ok' : gn.reason,
        http: gn.status,
        matches: items.length,
      })
      news.push(
        ...items.map((i) => ({
          title: i.title,
          url: i.url,
          publisher: i.publisher || null,
          published: isoDate(i.published),
          type: 'news',
        })),
      )
    }

    tavilyResult = await tavily(
      `${track.track} UN climate negotiations COP31 outcome and what to expect at SB66 June 2027`,
      { env, fetchImpl },
    )
    log.push({ source: 'Tavily search', status: tavilyResult.status })
  }

  const seen = new Set()
  return {
    wgSlug,
    wgName: track.wgName,
    track: track.track,
    agendaItems: track.agendaItems,
    since,
    generatedAt: new Date().toISOString(),
    official,
    publishers,
    news: news.filter((n) => {
      const k = n.title.toLowerCase()
      if (seen.has(k)) return false
      seen.add(k)
      return true
    }),
    webSearch: tavilyResult.results.map((r) => ({ ...r, via: 'Tavily' })),
    log,
  }
}
