import { canonicalResourceUrl } from './resourceHub.js'

export const POLICY_STREAMS = Object.freeze({
  eu: 'EU climate policy',
  unfccc: 'UNFCCC',
  g20: 'G20',
})

export function validatePolicyNews(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('News metadata must be an object.')
  const text = (key, max, required = true) => {
    const value = typeof input[key] === 'string' ? input[key].trim() : ''
    if ((required && !value) || value.length > max)
      throw new Error(
        `News ${key} is required and must be at most ${max} characters.`,
      )
    return value
  }
  if (!Object.hasOwn(POLICY_STREAMS, input.stream))
    throw new Error('Choose EU climate policy, UNFCCC, or G20.')
  const date = (key, required = true) => {
    const value = text(key, 35, required)
    if (!value && !required) return null
    if (
      !/^\d{4}-\d{2}-\d{2}T/.test(value) ||
      !Number.isFinite(Date.parse(value))
    )
      throw new Error(`News ${key} must be an ISO timestamp.`)
    return new Date(value).toISOString()
  }
  if (
    !Array.isArray(input.citations) ||
    !input.citations.length ||
    input.citations.length > 10
  )
    throw new Error('News requires one to ten source citations.')
  const citations = [...new Set(input.citations.map(canonicalResourceUrl))]
  return {
    stream: input.stream,
    sourcePublishedAt: date('sourcePublishedAt'),
    checkedAt: date('checkedAt'),
    deadlineAt: date('deadlineAt', false),
    status: text('status', 100),
    significance: text('significance', 1000),
    caveat: text('caveat', 600),
    provenance: text('provenance', 200),
    citations,
  }
}

export function selectPolicyNews(items, { stream = '', search = '' } = {}) {
  const needle = search.trim().toLowerCase()
  return items
    .filter(
      (item) =>
        item.policyNews &&
        (!stream || item.policyNews.stream === stream) &&
        (!needle ||
          [
            item.title,
            item.summary,
            item.publisher,
            item.policyNews.significance,
          ]
            .join(' ')
            .toLowerCase()
            .includes(needle)),
    )
    .sort(
      (a, b) =>
        Date.parse(b.policyNews.sourcePublishedAt) -
        Date.parse(a.policyNews.sourcePublishedAt),
    )
}
