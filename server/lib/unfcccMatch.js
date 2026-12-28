// Compare one organisation with UNFCCC's admitted NGOs by name and website.
// The host's daily report (unfccc-admitted/match.mjs) uses the same rules.
const DROP = new Set(
  'the of for and in on a an to de du des la le les et pour en del los las el y e da do dos das para der die das und fur ngo ong inc ltd limited pvt llc org asbl ev'.split(
    ' ',
  ),
)
// Hosts many organisations share: the same host proves nothing.
const SHARED =
  /(^|\.)(facebook|instagram|linkedin|twitter|x|tiktok|youtube|whatsapp|linktr|google|wixsite|wordpress|blogspot|weebly|github|vercel|netlify|lovable|railway|carrd|notion|medium|bit)\.[a-z.]+$/

export function fold(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’`]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

// The same word in other languages, so translated names still line up.
const SAME = [
  [/^universi(ty|te|tat|taet|dad|dade|ta|teit|tet)$/, 'university'],
  [
    /^(foundation|fondation|fundacion|fundacao|fondazione|stiftung)$/,
    'foundation',
  ],
  [/^(center|centre|centro|zentrum)$/, 'centre'],
  [/^organi[sz](ation|acion|acao)$/, 'organisation'],
]

export const words = (text) =>
  fold(text)
    .split(' ')
    .filter((word) => word && !DROP.has(word))
    .map((word) => SAME.find(([pattern]) => pattern.test(word))?.[1] || word)

/** The name without its bracketed parts, and those parts on their own. */
function parts(name) {
  const inside = [...String(name).matchAll(/\(([^)]+)\)/g)].map((m) => m[1])
  return { main: String(name).replace(/\([^)]*\)/g, ' '), inside }
}

export function websiteHost(website) {
  const text = String(website || '').trim()
  const found = text.match(/^(?:https?:\/\/)*([^\s/?#,;]+\.[^\s/?#,;]+)/i)?.[1]
  if (!found || found.includes('@')) return ''
  const clean = found
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/:\d+$/, '')
  return SHARED.test(clean) ? '' : clean
}

/** Share of words two names have in common, 0 to 1 (Dice). */
export function similarity(a, b) {
  const left = new Set(a)
  const right = new Set(b)
  if (!left.size || !right.size) return 0
  let common = 0
  for (const word of left) if (right.has(word)) common += 1
  return (2 * common) / (left.size + right.size)
}

export function indexOf(admitted) {
  return admitted.map((org) => {
    const { main, inside } = parts(org.name)
    return {
      org,
      // The full name, and any bracketed short name of two words or more.
      names: [main, ...inside]
        .map(words)
        .filter((list, i) => i === 0 || list.length > 1),
      host: websiteHost(org.website),
    }
  })
}

/**
 * result: 'match' (same name or same website), 'possible' (similar name, a
 * person must look), or 'none'.
 */
export function findAdmitted(candidate, index) {
  const own = parts(candidate.name)
  const names = [own.main, ...own.inside]
    .map(words)
    .filter((list) => list.length)
  const site = websiteHost(candidate.website)
  let best = null
  for (const entry of index) {
    const sameSite = Boolean(site) && site === entry.host
    let score = 0
    // A single shared word, such as an acronym, is not an identity.
    for (const list of names)
      for (const theirs of entry.names)
        if (theirs.length > 1) score = Math.max(score, similarity(list, theirs))
    const sameName = score === 1
    const rank = (sameSite ? 2 : 0) + (sameName ? 2 : 0) + score
    if (!sameSite && !sameName && score < 0.75) continue
    if (!best || rank > best.rank)
      best = {
        rank,
        result: sameSite || sameName ? 'match' : 'possible',
        by:
          [sameName && 'name', sameSite && 'website']
            .filter(Boolean)
            .join(' and ') || 'similar name',
        org: entry.org,
      }
  }
  return best
    ? { result: best.result, by: best.by, org: best.org }
    : { result: 'none', by: '', org: null }
}

export function verdict(claims, found) {
  if (claims && found.result === 'match') return 'claim_supported'
  if (claims && found.result === 'possible') return 'claim_similar'
  if (claims) return 'claim_not_found'
  if (found.result === 'match') return 'listed_not_claimed'
  if (found.result === 'possible') return 'similar_not_claimed'
  return 'not_listed'
}
