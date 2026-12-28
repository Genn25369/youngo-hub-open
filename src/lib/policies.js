// Search, dates and language choice for the policies pages. The library itself
// comes from GET /api/member/policies: it is for signed-in members, so none of
// its content may be written here.
import { useApi } from './api.js'

const LANGUAGE_KEY = 'youngo-hub:policy-language'
const DAY = 24 * 60 * 60 * 1000

// Each language in its own name, for people looking for theirs.
const LANGUAGE_NAMES = {
  EN: 'English',
  AR: 'العربية',
  ZH: '中文',
  FR: 'Français',
  PT: 'Português',
  RU: 'Русский',
  ES: 'Español',
}

let lastLibrary = null

/** The library, shown at once on return visits while it loads again. */
export function usePolicyLibrary() {
  const query = useApi('/member/policies')
  if (query.data) lastLibrary = query.data
  if (query.loading && lastLibrary)
    return { ...query, data: lastLibrary, loading: false }
  return query
}

const fold = (value) =>
  String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Every word must appear somewhere in what the library says about a policy. */
export function searchPolicies(items, query) {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return items
  return items.filter((item) => {
    const text = fold(
      [
        item.title,
        item.summary,
        item.categoryLabel,
        item.typeLabel,
        item.status,
        item.issue,
        item.year,
        item.keywords,
        ...item.covers,
        ...item.languages.map((language) => language.label),
      ].join(' '),
    )
    return words.every((word) => text.includes(word))
  })
}

/** "YOUNGO Code of Conduct" is just "Code of Conduct" inside the Hub. */
export function policyTitle(policy) {
  return policy.title.replace(/^YOUNGO /, '')
}

/** "2014", "2027-01" and "2025-02-03", without inventing missing precision. */
export function formatPolicyDate(value, month = 'long') {
  if (!value) return ''
  const [year, monthPart, day] = value.split('-').map(Number)
  if (!monthPart) return String(year)
  return new Intl.DateTimeFormat('en-GB', {
    day: day ? 'numeric' : undefined,
    month,
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, monthPart - 1, day || 1)))
}

/** The one-line status in the register: "Issue 2, Feb 2025". */
export function policyDateLine(policy) {
  if (policy.draft) return policy.draft
  const date = policy.updated || policy.adopted
  const short = formatPolicyDate(date?.slice(0, 7), 'short')
  if (policy.issue) return `${policy.issue}, ${short}`
  return `${policy.updated ? 'Updated' : 'Adopted'} ${short}`
}

/** Only exceptions get a flag, so most rows stay quiet. */
export function policyFlag(policy, now = Date.now()) {
  if (policy.draft) return 'Draft'
  if (policy.underReform) return 'Under reform'
  if (policy.flag === 'past') return 'Past conference'
  if (!policy.nextReview) return ''
  const due = Date.parse(`${policy.nextReview}-01T00:00:00Z`)
  return due - now <= 31 * DAY
    ? `Review due ${formatPolicyDate(policy.nextReview, 'short')}`
    : ''
}

/** Label and value pairs for the details panel on a policy page. */
export function policyStatus(policy) {
  const by = policy.adoptedBy ? `, by ${policy.adoptedBy}` : ''
  return [
    policy.draft && ['Status', `${policy.draft}, not yet adopted`],
    policy.underReform && ['Status', 'Under reform'],
    policy.flag === 'past' && ['Status', 'Written for a past conference'],
    policy.issue && !policy.draft && ['Current issue', policy.issue],
    policy.adopted && ['Adopted', formatPolicyDate(policy.adopted) + by],
    policy.updated && ['Updated', formatPolicyDate(policy.updated)],
    policy.replaces && [
      policy.draft ? 'Previous issue' : 'Replaces',
      policy.replaces,
    ],
    policy.nextReview && ['Next review', formatPolicyDate(policy.nextReview)],
  ].filter(Boolean)
}

/** The link for a language, or null when there is no translation. */
export function policyHref(policy, code = 'EN') {
  return (
    policy.languages.find((language) => language.code === code)?.href || null
  )
}

export function languageName(code) {
  return LANGUAGE_NAMES[code] || code
}

export function readPolicyLanguage() {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY)
    return Object.hasOwn(LANGUAGE_NAMES, saved) ? saved : 'EN'
  } catch {
    return 'EN'
  }
}

export function savePolicyLanguage(code) {
  try {
    localStorage.setItem(LANGUAGE_KEY, code)
  } catch {
    // Private browsing: the choice lasts for this page only.
  }
}
