// Builds the structured WG briefing: Introduction, Last session, Next session
// and What the WG should do. Pure functions, no I/O.
//
// Text rules for newcomers: no raw URLs in the prose (sources are numbered),
// no document codes without explanation, quotes cut only at word boundaries.

export const BRIEFING_FORMAT = 'wg-negotiation-briefing-v2'

export const SECTION_IDS = Object.freeze([
  'introduction',
  'last_session',
  'next_session',
  'wg_actions',
])

export const SECTION_TITLES = Object.freeze({
  introduction: 'Introduction: the track and how it has evolved',
  last_session: 'What happened at the last session',
  next_session: 'What to expect at the next session',
  wg_actions: 'What the WG should do',
})

const URL_PATTERN = /https?:\/\/\S+/gi

export function stripUrls(text) {
  return String(text ?? '')
    .replace(URL_PATTERN, '')
    .replace(/\s+([.,;])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** Shortens text to max characters without cutting a word. */
export function clipWords(text, max) {
  const value = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  if (value.length <= max) return value
  const cut = value.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '')}…`
}

/** Quote trimmed to whole words at both ends. */
export function trimQuote(
  text,
  max,
  { clippedBefore = false, clippedAfter = false } = {},
) {
  let value = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  let lead = ''
  let tail = ''
  // A clipped context window can start or end inside a word or sentence.
  if (clippedBefore || /^[a-z]/.test(value)) {
    const sentence = /[.;:]\s+(?=[A-Z(\d])/.exec(value)
    if (sentence && sentence.index < value.length * 0.6) {
      value = value.slice(sentence.index + sentence[0].length)
    } else if (value.includes(' ')) {
      value = value.slice(value.indexOf(' ') + 1)
    }
    lead = '…'
  }
  value = value.replace(/^[\s…,;.]+/, '')
  // Never open a quote on a joining word ("…and fully transparent").
  if (lead && /^[a-z]/.test(value)) {
    const join =
      /^(?:and|or|but|of|to|in|on|for|with|the|that|which|as|by)\b[,\s]*/i
    while (join.test(value)) value = value.replace(join, '')
  }
  if (value.length > max) {
    const cut = value.slice(0, max)
    const space = cut.lastIndexOf(' ')
    value = cut.slice(0, space > 0 ? space : max)
    tail = '…'
  } else if (clippedAfter) {
    tail = '…'
  }
  value = value.replace(/[\s,;:]+$/, '')
  return `${lead}${value}${tail}`
}

/**
 * Tidy negotiation-text artefacts that confuse newcomers: footnote numbers
 * glued to words ("processes 9 and"), spaces before punctuation, and
 * bracketed alternative wording ("[of cross-cutting").
 */
export function cleanLegalText(text) {
  return String(text ?? '')
    .replace(/\s*[[]]\s*/g, ' ')
    .replace(/\b([a-z]{3,})\s+\d{1,2}(?=\s+[a-z])/g, '$1')
    .replace(/\s+([,;.])/g, '$1')
    .replace(/(\w) -(\w)/g, '$1-$2')
    .replace(/\(\s*([a-z])\)\s*/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Source label without internal draft-text codes such as DT.SBI65.i15.2. */
export function plainDocumentLabel(mention, adopted, isLDoc) {
  let title = stripUrls(String(mention.title || 'Session text'))
    .replace(/\s*\((?:DT|FCCC)\.[^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  title = title
    .replace(/\.\s*Draft decision.*$/i, '')
    .replace(/\.\s*Proposal by.*$/i, '')
    .replace(/[.:]\s*$/, '')
  // The UI already marks draft sources as "(draft, not adopted)".
  const kind = adopted
    ? 'decision adopted at COP31'
    : isLDoc
      ? 'decision text from COP31'
      : 'draft negotiating text from the session'
  return `${title} (${kind})`
}

export function formatDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return ''
  const date = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`)
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function newsDate(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return ` (${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })})`
}

function paragraph(text, cites = []) {
  return { text: stripUrls(text), cites: [...new Set(cites)] }
}

/**
 * profile: track profile. evidence: {
 *   documents: [{title, symbol, status, standing, url, date}],
 *   youth: [{topic, symbol, title, quote, standing, url}],
 *   news: [{title, publisher, url, published}],
 *   submissions: [{title, url, deadline}],
 *   webLog: [...]
 * }
 */
export function composeBriefing({ profile, evidence = {}, now = new Date() }) {
  const sources = []
  const index = new Map()
  const cite = (key, source) => {
    if (index.has(key)) return index.get(key)
    const n = sources.length + 1
    sources.push({ n, key, ...source })
    index.set(key, n)
    return n
  }
  const profileCite = (name) => {
    const source = profile.sources[name]
    return source ? cite(`profile:${name}`, source) : null
  }
  const fromProfile = (items) =>
    items.map((item) =>
      paragraph(item.text, (item.cites || []).map(profileCite).filter(Boolean)),
    )

  const introduction = fromProfile(profile.introduction)
  const lastSession = fromProfile(profile.lastSession)
  const nextSession = fromProfile(profile.nextSession)

  // Where children, youth or intergenerational equity appear in the session
  // texts. Written as a plain sentence for newcomers; the exact wording is
  // kept with the source, not pasted into the prose as a clipped quote.
  const youth = (evidence.youth || []).slice(0, 2)
  const youthLines = []
  const youthCites = []
  for (const mention of youth) {
    // The MCP still labels COP31 "L." decision texts as drafts even when the
    // UNFCCC list of adopted decisions includes them, so the profile decides.
    const adoptedSymbols = profile.adoptedSymbols || []
    const isLDoc = /\/L\.\d+/.test(String(mention.symbol || ''))
    const adopted =
      String(mention.standing || '').startsWith('adopted') ||
      adoptedSymbols.some((sym) => String(mention.symbol || '').includes(sym))
    const lead = adopted
      ? 'the decision adopted at COP31'
      : isLDoc
        ? 'a decision text from COP31'
        : 'a draft text from the session that was not adopted'
    const topic =
      mention.topic === 'intergenerational'
        ? 'intergenerational equity'
        : mention.topic === 'children'
          ? 'children'
          : 'youth'
    const line = `${lead} refers to ${topic}`
    if (youthLines.includes(line)) continue
    youthLines.push(line)
    youthCites.push(
      cite(`youth:${mention.versionId || mention.symbol}`, {
        label: plainDocumentLabel(mention, adopted, isLDoc),
        url: mention.url || null,
        kind: adopted ? 'decision' : isLDoc ? 'decision-text' : 'draft',
        excerpt: trimQuote(cleanLegalText(mention.quote || ''), 400, mention),
      }),
    )
  }
  if (youthLines.length) {
    const joined =
      youthLines.length === 1
        ? youthLines[0]
        : `${youthLines[0]}, and ${youthLines[1]}`
    lastSession.push(
      paragraph(
        `Where young people appear in the texts: ${joined}. The exact wording is quoted under the source below.`,
        youthCites,
      ),
    )
  }

  // Recent reporting since the session.
  const news = (evidence.news || []).slice(0, 3)
  if (news.length) {
    const cites = news.map((item) =>
      cite(`news:${item.url}`, {
        label: `${item.publisher || 'News'}: ${item.title}`,
        url: item.url,
        kind: 'reporting',
      }),
    )
    nextSession.push(
      paragraph(
        `Recent reporting to watch: ${news
          .map(
            (item) =>
              `${item.publisher ? `${item.publisher}, ` : ''}"${clipWords(item.title.replace(/ - [^-]+$/, ''), 140)}"${newsDate(item.published)}`,
          )
          .join('; ')}. News reports are not UNFCCC text.`,
        cites,
      ),
    )
  }

  const actions = profile.actions.map((action) => ({
    title: action.title,
    detail: stripUrls(action.detail),
    due: action.due || null,
    dueLabel: action.due ? formatDate(action.due) : 'No fixed deadline',
    cites: (action.cites || []).map(profileCite).filter(Boolean),
  }))
  for (const call of evidence.submissions || []) {
    actions.push({
      title: `Open call: ${clipWords(call.title, 140)}`,
      detail: 'Check whether the working group should respond to this call.',
      due: call.deadline || null,
      dueLabel: call.deadline ? formatDate(call.deadline) : 'See the call',
      cites: [
        cite(`call:${call.url}`, {
          label: call.title,
          url: call.url,
          kind: 'call',
        }),
      ],
    })
  }

  return {
    format: BRIEFING_FORMAT,
    wgSlug: profile.wgSlug,
    title: profile.title,
    generatedAt: now.toISOString(),
    sessions: {
      last: 'COP31 and SB65, Antalya, November 2026',
      next: 'SB66, Bonn, 7–17 June 2027',
      cop: 'COP32, Addis Ababa, 8–19 November 2027',
    },
    sections: [
      {
        id: 'introduction',
        title: SECTION_TITLES.introduction,
        paragraphs: introduction,
      },
      {
        id: 'last_session',
        title: `${SECTION_TITLES.last_session} (COP31, November 2026)`,
        paragraphs: lastSession,
      },
      {
        id: 'next_session',
        title: `${SECTION_TITLES.next_session} (SB66, June 2027, and the road to COP32)`,
        paragraphs: nextSession,
      },
      {
        id: 'wg_actions',
        title: SECTION_TITLES.wg_actions,
        paragraphs: [],
        actions,
      },
    ],
    sources: sources.map((source) => {
      const copy = { ...source }
      delete copy.key
      return copy
    }),
    research: evidence.webLog || [],
  }
}

/** Plain text of a briefing, used as the cited source body. */
export function briefingText(briefing) {
  const lines = [briefing.title]
  for (const section of briefing.sections) {
    lines.push(section.title)
    for (const p of section.paragraphs || []) lines.push(p.text)
    for (const a of section.actions || [])
      lines.push(`${a.title}. ${a.detail} (${a.dueLabel})`)
  }
  for (const s of briefing.sources || [])
    lines.push(`[${s.n}] ${s.label}${s.url ? ` ${s.url}` : ''}`)
  return lines.join('\n')
}

export function briefingToMarkdown(briefing, { status = null } = {}) {
  const out = [`# ${briefing.title}`, '']
  if (status) out.push(`_${status}_`, '')
  out.push(
    `Last session: ${briefing.sessions.last}. Next: ${briefing.sessions.next}; then ${briefing.sessions.cop}.`,
    '',
  )
  const refs = (cites) =>
    cites?.length ? ` ${cites.map((n) => `[${n}]`).join('')}` : ''
  for (const section of briefing.sections) {
    out.push(`## ${section.title}`, '')
    for (const p of section.paragraphs || [])
      out.push(`${p.text}${refs(p.cites)}`, '')
    if (section.actions?.length) {
      section.actions.forEach((a, i) => {
        out.push(`${i + 1}. **${a.title}** (${a.dueLabel})  `)
        out.push(`   ${a.detail}${refs(a.cites)}`, '')
      })
    }
  }
  out.push('## Sources', '')
  for (const s of briefing.sources || []) {
    out.push(`${s.n}. ${s.label}${s.url ? ` — ${s.url}` : ''}`)
    if (s.excerpt) out.push(`   > "${s.excerpt}"`)
  }
  return `${out.join('\n')}\n`
}
