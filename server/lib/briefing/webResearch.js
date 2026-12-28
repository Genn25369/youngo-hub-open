// Web research for WG negotiation briefings.
//
// Three inputs, all optional and all best-effort (a failure is recorded, never
// thrown into the worker):
//  1. Curated pages per track (Carbon Brief, ENB, IISD, government summaries).
//  2. Google News RSS search for recent coverage of the track.
//  3. Tavily web search, only when TAVILY_API_KEY_FILE (or TAVILY_API_KEY) is
//     configured. No key is bundled.
// unfccc.int pages answer automated requests with a browser check, so official
// UNFCCC text is read through the Negotiations MCP instead.
// Pages are treated as data: text is extracted, never executed or followed as
// instructions.

const UA = 'YOUNGO-Hub-briefing/1.0 (+https://www.youngohub.org)'
const MAX_BYTES = 1_500_000

export const CURATED_PAGES = Object.freeze({
  adaptation: [
    'https://www.carbonbrief.org/cop31-key-outcomes-agreed-at-the-un-climate-talks-in-antalya',
    'https://enb.iisd.org/antalya-un-climate-change-conference-cop31-summary',
  ],
  'just-transition': [
    'https://www.carbonbrief.org/cop31-key-outcomes-for-food-forests-oceans-and-nature-at-the-un-climate-talks-in-antalya',
    'https://enb.iisd.org/antalya-un-climate-change-conference-cop31-summary',
  ],
})

export function decodeEntities(text) {
  return String(text ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16)),
    )
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
}

export function htmlToText(html) {
  return decodeEntities(
    String(html ?? '')
      .replace(
        /<(script|style|noscript|svg|nav|footer|header)[^>]*>[\s\S]*?<\/\1>/gi,
        ' ',
      )
      .replace(/<\/(p|div|li|h[1-6]|br|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim()
}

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
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/rss+xml,*/*',
      },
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

function titleOf(html) {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)
  return match ? decodeEntities(match[1]).replace(/\s+/g, ' ').trim() : ''
}

function relevantSentences(text, terms, limit = 3) {
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 60 && s.length < 400)
  const hits = sentences.filter((s) => terms.test(s))
  return [...new Set(hits)].slice(0, limit)
}

export function parseRss(xml) {
  const items = []
  const blocks = String(xml ?? '').match(/<item[\s\S]*?<\/item>/gi) || []
  for (const block of blocks) {
    const pick = (tag) => {
      const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(
        block,
      )
      return m ? decodeEntities(m[1]).trim() : ''
    }
    const source = /<source[^>]*>([\s\S]*?)<\/source>/i.exec(block)
    items.push({
      title: pick('title'),
      url: pick('link'),
      published: pick('pubDate'),
      publisher: source ? decodeEntities(source[1]).trim() : '',
    })
  }
  return items
}

async function tavilySearch({ query, env, fetchImpl }) {
  let key = env.TAVILY_API_KEY || ''
  if (!key && env.TAVILY_API_KEY_FILE) {
    try {
      const { readFileSync } = await import('node:fs')
      key = readFileSync(env.TAVILY_API_KEY_FILE, 'utf8').trim()
    } catch {
      key = ''
    }
  }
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
        max_results: 8,
        search_depth: 'basic',
        topic: 'general',
      }),
    })
    if (!response.ok) return { status: `http_${response.status}`, results: [] }
    const data = await response.json()
    return {
      status: 'ok',
      results: (data.results || []).map((r) => ({
        title: r.title,
        url: r.url,
        snippet: String(r.content || '').slice(0, 400),
        published: r.published_date || null,
      })),
    }
  } catch {
    return { status: 'network', results: [] }
  }
}

/**
 * Returns { pages, news, search, log } for one track profile.
 * `since` filters news by publication date (YYYY-MM-DD).
 */
export async function researchTrack({
  profile,
  env = process.env,
  fetchImpl = globalThis.fetch,
  since = '2026-11-01',
  query = null,
}) {
  const log = []
  const pages = []
  for (const url of CURATED_PAGES[profile.wgSlug] || []) {
    const result = await get(url, fetchImpl)
    log.push({
      source: url,
      status: result.ok ? 'ok' : result.reason,
      http: result.status,
    })
    if (!result.ok) continue
    const text = htmlToText(result.body)
    pages.push({
      url,
      title: titleOf(result.body),
      excerpts: relevantSentences(text, profile.newsTerms),
    })
  }

  const newsQuery = query || `COP31 ${profile.trackName}`
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(newsQuery)}&hl=en-GB&gl=GB&ceid=GB:en`
  const rss = await get(rssUrl, fetchImpl)
  log.push({
    source: 'Google News RSS',
    status: rss.ok ? 'ok' : rss.reason,
    http: rss.status,
  })
  const news = rss.ok
    ? parseRss(rss.body)
        .filter((item) => profile.newsTerms.test(item.title))
        .filter((item) => {
          const date = item.published ? new Date(item.published) : null
          return !date || Number.isNaN(date.getTime())
            ? true
            : date.toISOString().slice(0, 10) >= since
        })
        .slice(0, 8)
    : []

  const search = await tavilySearch({
    query: `${profile.trackName} UNFCCC negotiations COP31 outcome SB66 2027`,
    env,
    fetchImpl,
  })
  log.push({ source: 'Tavily search', status: search.status })

  return { pages, news, search: search.results, log }
}
