// Strict validation of an agent-submitted WG negotiation briefing.
//
// Input (agent schema):
// {
//   wgSlug, period, title?,
//   sections: {
//     introduction: [{ text, cites: [n] }],
//     last_session: [{ text, cites: [n] }],
//     next_session: [{ text, cites: [n] }],
//     wg_actions:   [{ title, detail, due: "YYYY-MM-DD" | null, cites: [n] }]
//   },
//   sources: [{ n, title, url, type: official_unfccc | mcp | news | analysis, excerpt? }]
// }
//
// Output: the stored briefing in the wg-negotiation-briefing-v2 shape that the
// review UI and the reviewer edit flow already use.
import { trimQuote } from './compose.js'
import { BRIEFING_FORMAT, SECTION_IDS, SECTION_TITLES } from './compose.js'
import { negotiationTrackFor, NEGOTIATION_WG_TRACKS } from './tracks.js'

export const SOURCE_TYPES = Object.freeze([
  'official_unfccc',
  'mcp',
  'news',
  'analysis',
])

const SOURCE_TYPE_LABEL = {
  official_unfccc: 'official UNFCCC text',
  mcp: 'Negotiations MCP record',
  news: 'news, not UNFCCC text',
  analysis: 'analysis, not UNFCCC text',
}

const PERIOD = /^\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i
const RAW_URL = /https?:\/\/|www\.|\b[a-z0-9-]+\.(?:int|org|com|net|io)\//i
// Internal draft-text codes and document symbols that newcomers cannot read.
const CODES = [
  /\bDT\.[A-Z]+\d/i,
  /\bFCCC\/[A-Z]/,
  /\b(?:SBSTA|SBI|COP|CMA|CMP)\s?\d{1,2}\.i\d/i,
  /\bparagraphs? (?:changed|added|removed)\b/i,
  /\btext evolution\b/i,
]

export const LIMITS = Object.freeze({
  paragraphsPerSection: [1, 12],
  actions: [1, 12],
  sources: [1, 40],
  paragraphChars: 2500,
  actionTitleChars: 200,
  actionDetailChars: 1500,
  excerptChars: 600,
  outcomes: [0, 8],
  outcomeLabelChars: 120,
  ownerChars: 80,
  paragraphWarnChars: 600,
})

// Status chips agents can put on key outcomes.
export const OUTCOME_STATUSES = Object.freeze({
  adopted: 'Adopted',
  draft: 'Draft',
  deferred: 'Deferred',
  no_agreement: 'No agreement',
})

export const DEFAULT_OWNER = 'Whole WG'

// Common negotiation acronyms that should be spelled out the first time.
const ACRONYMS = {
  ACE: 'Action for Climate Empowerment',
  GGA: 'global goal on adaptation',
  NAP: 'national adaptation plan',
  NAPs: 'national adaptation plans',
  LDC: 'least developed countr',
  LDCs: 'least developed countries',
  SIDS: 'small island developing States',
  GCF: 'Green Climate Fund',
  GEF: 'Global Environment Facility',
  SCF: 'Standing Committee on Finance',
  CTCN: 'Climate Technology Centre and Network',
  TEC: 'Technology Executive Committee',
  NCQG: 'new collective quantified goal',
  JTWP: 'just transition work programme',
  SJWA: 'Sharm el-Sheikh joint work on agriculture',
  NDC: 'nationally determined contribution',
  NDCs: 'nationally determined contributions',
  CMA: 'meeting of the Parties to the Paris Agreement',
  SBSTA: 'Subsidiary Body for Scientific and Technological Advice',
  SBI: 'Subsidiary Body for Implementation',
  GST: 'global stocktake',
  IPCC: 'Intergovernmental Panel on Climate Change',
}

function isDate(value) {
  if (!DATE.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

function dueLabel(due) {
  if (!due) return 'No fixed deadline'
  return new Date(`${due}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

class Errors {
  constructor() {
    this.list = []
    this.warnings = []
  }
  add(path, message) {
    this.list.push({ path, message })
  }
  warn(path, message) {
    this.warnings.push({ path, message })
  }
}

function sentences(text) {
  return String(text)
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/)
    .map((part) => part.trim())
    .filter(Boolean)
}

/** Warns (does not reject) about long paragraphs and acronyms not spelled out. */
function readabilityWarnings(errors, briefing) {
  const texts = []
  for (const section of briefing.sections) {
    ;(section.paragraphs || []).forEach((p, i) =>
      texts.push([`sections.${section.id}[${i}]`, p.text]),
    )
    ;(section.actions || []).forEach((a, i) =>
      texts.push([`sections.${section.id}[${i}].detail`, a.detail]),
    )
  }
  for (const [path, text] of texts) {
    if (text.length > LIMITS.paragraphWarnChars)
      errors.warn(
        path,
        `This paragraph is ${text.length} characters. Shorter paragraphs (under ${LIMITS.paragraphWarnChars}) are easier to read on a phone.`,
      )
    if (sentences(text).length > 4)
      errors.warn(
        path,
        'This paragraph has more than four sentences. Consider splitting it.',
      )
  }
  const all = texts.map(([, text]) => text).join('\n')
  const seen = new Set()
  for (const [acronym, meaning] of Object.entries(ACRONYMS)) {
    const base = acronym.replace(/s$/, '')
    if (seen.has(base)) continue
    const used = new RegExp(`\\b${acronym}\\b`).test(all)
    if (!used) continue
    seen.add(base)
    const spelled = new RegExp(
      `\\(${acronym}s?\\)|\\b${acronym}s?\\s*\\(|${meaning.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
      'i',
    ).test(all)
    if (!spelled)
      errors.warn(
        'sections',
        `"${acronym}" is used but not spelled out. Write "${meaning} (${acronym})" the first time.`,
      )
  }
}

function prose(errors, path, value, { max, required = true } = {}) {
  if (typeof value !== 'string' || !value.trim()) {
    if (required) errors.add(path, 'Text is required.')
    return ''
  }
  const text = value.replace(/\r\n/g, '\n').trim()
  if (text.length > max)
    errors.add(path, `Text is longer than ${max} characters.`)
  if (RAW_URL.test(text))
    errors.add(
      path,
      'Do not put web addresses in the text. Cite the source by its number instead.',
    )
  for (const code of CODES)
    if (code.test(text)) {
      errors.add(
        path,
        'Do not use document codes (such as DT.SBI65.i15.2 or FCCC/...) or change counts in the text. Name the document in plain words.',
      )
      break
    }
  if (EMAIL.test(text))
    errors.add(path, 'Text cannot contain an email address.')
  return text
}

function cites(errors, path, value, sourceNumbers) {
  if (!Array.isArray(value) || value.length === 0) {
    errors.add(path, 'Cite at least one source by its number.')
    return []
  }
  const out = []
  for (const raw of value) {
    const n = Number(raw)
    if (!Number.isInteger(n) || !sourceNumbers.has(n)) {
      errors.add(path, `Source ${JSON.stringify(raw)} is not in sources.`)
      continue
    }
    if (!out.includes(n)) out.push(n)
  }
  return out.sort((a, b) => a - b)
}

/**
 * Returns { ok, errors, briefing, wgSlug, period } .
 */
const SHORT_WORDS = new Set([
  'a',
  'i',
  'an',
  'as',
  'at',
  'be',
  'by',
  'do',
  'if',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'so',
  'to',
  'up',
  'us',
  'we',
  'no',
])

/**
 * Agents sometimes paste quotes cut mid-word ("...just t…", "…rights, the").
 * Repair the cut ends so quotes always start and stop on whole words.
 */
export function tidyExcerpt(text) {
  let value = String(text).replace(/\s+/g, ' ').trim()
  const clippedBefore = /^(\.\.\.|…)/.test(value)
  const clippedAfter = /(\.\.\.|…)$/.test(value)
  value = value.replace(/^(\.\.\.|…)+\s*/, '').replace(/\s*(\.\.\.|…)+$/, '')
  if (clippedAfter) {
    const words = value.split(' ')
    const last = (words[words.length - 1] || '').replace(/[^\p{L}]/gu, '')
    if (
      words.length > 1 &&
      last.length <= 2 &&
      !SHORT_WORDS.has(last.toLowerCase())
    )
      words.pop()
    value = words.join(' ')
  }
  // Keep the agent's first word: an ellipsis plus a lowercase word is usually a
  // whole word at a sentence boundary, not a cut ("…rights, the right to").
  const lead = clippedBefore || /^[a-z]/.test(value) ? '…' : ''
  const tidy = trimQuote(
    value.replace(/^[a-z]/, (c) => c.toUpperCase()),
    LIMITS.excerptChars,
    { clippedAfter },
  )
  const restored = /^[a-z]/.test(value)
    ? tidy.charAt(0).toLowerCase() + tidy.slice(1)
    : tidy
  return `${lead}${restored}`
}

export function validateBriefingSubmission(input) {
  const errors = new Errors()
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return {
      ok: false,
      errors: [{ path: '$', message: 'The submission must be a JSON object.' }],
    }

  const wgSlug = String(input.wgSlug || '').trim()
  const track = negotiationTrackFor(wgSlug)
  if (!track)
    errors.add(
      'wgSlug',
      `wgSlug must be a working group with a negotiation track (${NEGOTIATION_WG_TRACKS.map((t) => t.wgSlug).join(', ')}).`,
    )

  const period = String(input.period || '').trim()
  if (!PERIOD.test(period))
    errors.add('period', 'period must be "YYYY-MM-DD/YYYY-MM-DD".')
  else {
    const [from, to] = period.split('/')
    if (!isDate(from) || !isDate(to) || from > to)
      errors.add('period', 'period dates must be real dates, start before end.')
  }

  // Sources first, so citations can be checked against them.
  const sources = []
  const sourceNumbers = new Set()
  if (!Array.isArray(input.sources) || input.sources.length === 0) {
    errors.add('sources', 'List at least one source.')
  } else {
    if (input.sources.length > LIMITS.sources[1])
      errors.add('sources', `Use at most ${LIMITS.sources[1]} sources.`)
    input.sources.forEach((source, i) => {
      const path = `sources[${i}]`
      const n = Number(source?.n)
      if (!Number.isInteger(n) || n < 1)
        errors.add(`${path}.n`, 'Each source needs a number n (1, 2, 3...).')
      else if (sourceNumbers.has(n))
        errors.add(`${path}.n`, `Source number ${n} is used twice.`)
      else sourceNumbers.add(n)
      const title = String(source?.title ?? source?.label ?? '').trim()
      if (!title || title.length > 300)
        errors.add(`${path}.title`, 'Each source needs a title (max 300).')
      const url = String(source?.url || '').trim()
      if (!/^https:\/\/[^\s/]+\.[^\s]+$/i.test(url))
        errors.add(`${path}.url`, 'Each source needs an https:// URL.')
      const type = String(source?.type || '').trim()
      if (!SOURCE_TYPES.includes(type))
        errors.add(
          `${path}.type`,
          `type must be one of: ${SOURCE_TYPES.join(', ')}.`,
        )
      const rawExcerpt =
        source?.excerpt == null ? null : String(source.excerpt).trim()
      const excerpt = rawExcerpt ? tidyExcerpt(rawExcerpt) : null
      if (excerpt && excerpt.length > LIMITS.excerptChars)
        errors.add(
          `${path}.excerpt`,
          `excerpt must be at most ${LIMITS.excerptChars} characters.`,
        )
      sources.push({
        n,
        label: title,
        url,
        type,
        kind: type,
        typeLabel: SOURCE_TYPE_LABEL[type] || null,
        ...(excerpt ? { excerpt } : {}),
      })
    })
    const sorted = [...sourceNumbers].sort((a, b) => a - b)
    if (sorted.some((n, i) => n !== i + 1))
      errors.add('sources', 'Source numbers must run 1, 2, 3... without gaps.')
  }

  const sectionsIn = input.sections
  const sections = []
  if (
    !sectionsIn ||
    typeof sectionsIn !== 'object' ||
    Array.isArray(sectionsIn)
  )
    errors.add(
      'sections',
      'sections must be an object with introduction, last_session, next_session and wg_actions.',
    )
  else {
    for (const key of Object.keys(sectionsIn))
      if (!SECTION_IDS.includes(key))
        errors.add(`sections.${key}`, `Unknown section "${key}".`)
    for (const id of SECTION_IDS) {
      const items = sectionsIn[id]
      const path = `sections.${id}`
      if (!Array.isArray(items)) {
        errors.add(path, `Section ${id} must be a list.`)
        continue
      }
      if (id === 'wg_actions') {
        const [min, max] = LIMITS.actions
        if (items.length < min || items.length > max)
          errors.add(path, `Give between ${min} and ${max} actions.`)
        sections.push({
          id,
          title: SECTION_TITLES.wg_actions,
          paragraphs: [],
          actions: items.map((action, i) => {
            const p = `${path}[${i}]`
            if (!action || typeof action !== 'object') {
              errors.add(p, 'Each action must be an object.')
              return {
                title: '',
                detail: '',
                due: null,
                dueLabel: '',
                cites: [],
              }
            }
            const title = prose(errors, `${p}.title`, action.title, {
              max: LIMITS.actionTitleChars,
            })
            const detail = prose(errors, `${p}.detail`, action.detail, {
              max: LIMITS.actionDetailChars,
            })
            let due = null
            if (!('due' in action))
              errors.add(
                `${p}.due`,
                'Each action needs "due": a date "YYYY-MM-DD", or null if there is no fixed deadline.',
              )
            else if (action.due !== null) {
              due = String(action.due)
              if (!isDate(due))
                errors.add(`${p}.due`, 'due must be "YYYY-MM-DD" or null.')
            }
            return {
              title,
              detail,
              due,
              dueLabel: dueLabel(due),
              cites: cites(errors, `${p}.cites`, action.cites, sourceNumbers),
            }
          }),
        })
        continue
      }
      const [min, max] = LIMITS.paragraphsPerSection
      if (items.length < min || items.length > max)
        errors.add(path, `Give between ${min} and ${max} paragraphs.`)
      sections.push({
        id,
        title:
          id === 'last_session'
            ? 'What happened at the last session (COP31, November 2026)'
            : id === 'next_session'
              ? 'What to expect at the next session (SB66, June 2027, and the road to COP32)'
              : SECTION_TITLES[id],
        paragraphs: items.map((item, i) => {
          const p = `${path}[${i}]`
          const obj = typeof item === 'string' ? { text: item } : item
          return {
            text: prose(errors, `${p}.text`, obj?.text, {
              max: LIMITS.paragraphChars,
            }),
            cites: cites(errors, `${p}.cites`, obj?.cites, sourceNumbers),
          }
        }),
      })
    }
  }

  // Status chips on key outcomes (optional; checked when present).
  const outcomes = []
  if (input.outcomes != null) {
    if (!Array.isArray(input.outcomes))
      errors.add('outcomes', 'outcomes must be a list.')
    else {
      if (input.outcomes.length > LIMITS.outcomes[1])
        errors.add(
          'outcomes',
          `Use at most ${LIMITS.outcomes[1]} outcome chips.`,
        )
      input.outcomes.forEach((outcome, i) => {
        const path = `outcomes[${i}]`
        const label = prose(errors, `${path}.label`, outcome?.label, {
          max: LIMITS.outcomeLabelChars,
        })
        const status = String(outcome?.status || '')
          .trim()
          .toLowerCase()
          .replace(/[\s-]+/g, '_')
        if (!Object.hasOwn(OUTCOME_STATUSES, status))
          errors.add(
            `${path}.status`,
            `status must be one of: ${Object.keys(OUTCOME_STATUSES).join(', ')}.`,
          )
        outcomes.push({
          label,
          status,
          statusLabel: OUTCOME_STATUSES[status] || null,
          cites: cites(errors, `${path}.cites`, outcome?.cites, sourceNumbers),
        })
      })
    }
  }

  // Optional owner on each action; defaults to "Whole WG".
  const actionsIn = Array.isArray(sectionsIn?.wg_actions)
    ? sectionsIn.wg_actions
    : []
  const actionsSection = sections.find((s) => s.id === 'wg_actions')
  if (actionsSection)
    actionsSection.actions.forEach((action, i) => {
      const raw = actionsIn[i]?.owner
      if (raw == null || String(raw).trim() === '') {
        action.owner = DEFAULT_OWNER
        return
      }
      action.owner = prose(errors, `sections.wg_actions[${i}].owner`, raw, {
        max: LIMITS.ownerChars,
      })
    })

  if (errors.list.length)
    return { ok: false, errors: errors.list, warnings: errors.warnings }

  readabilityWarnings(errors, { sections })

  const title =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, 200)
      : `${track.wgName} negotiations briefing`

  return {
    ok: true,
    errors: [],
    warnings: errors.warnings,
    wgSlug,
    period,
    briefing: {
      format: BRIEFING_FORMAT,
      wgSlug,
      title,
      period,
      generatedAt: new Date().toISOString(),
      writtenBy: 'agent',
      sessions: {
        last: 'COP31 and SB65, Antalya, November 2026',
        next: 'SB66, Bonn, 7–17 June 2027',
        cop: 'COP32, Addis Ababa, 8–19 November 2027',
      },
      sections,
      sources: sources.sort((a, b) => a.n - b.n),
      ...(outcomes.length ? { outcomes } : {}),
    },
  }
}
