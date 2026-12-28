/**
 * The session template, modelled on the Energy WG COP31 debrief post:
 * poster, title, hook, short intro, "What's on the agenda?" list, date and
 * time (UTC with local hints), a Register button, a closing line and a sign-off.
 *
 * Everything that shows a session (event page, announcement, group news, Home
 * notice and the group email) reads the same fields. The event description
 * and announcement body are composed from them here, and parseSessionText()
 * turns such text back into blocks for rendering. Older text that follows the
 * same shape (the Energy debrief itself) renders the same way; anything else
 * keeps its plain-paragraph rendering.
 */

export const TEMPLATES = Object.freeze([
  {
    value: 'energy',
    label: 'Debrief or open call (Energy-style)',
    hint: 'Hook, intro, agenda list, closing line and sign-off.',
  },
  {
    value: 'blank',
    label: 'Blank (title and free text only)',
    hint: 'Just a title and a description.',
  },
])

export const LAYOUT_LIMITS = Object.freeze({
  hook: 200,
  intro: 900,
  agendaItems: 8,
  agendaText: 160,
  closing: 300,
  signOff: 100,
  emoji: 12,
})

export const AGENDA_HEADING = "🔍 What's on the agenda?"

export const EMOJI_SUGGESTIONS = Object.freeze([
  '⚡',
  '🌍',
  '📑',
  '⚖️',
  '🚀',
  '🔍',
  '💡',
  '🤝',
  '📣',
  '🎤',
  '🗳️',
  '🌱',
  '🔥',
  '💬',
  '📚',
  '🧭',
  '✅',
  '🌊',
  '🏔️',
  '🌳',
  '💧',
  '🔋',
  '🎬',
  '⏳',
])

const PICTO = /\p{Extended_Pictographic}/u
const LEADING_EMOJI =
  /^(\p{Extended_Pictographic}(?:\uFE0F|\u20E3|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*)\s*/u
const PLAIN_BULLET = /^[-*•·–]\s+/
const SIGNOFF_LINE = /^(?:[—–-]\s*)?YOUNGO\s.+?(?:Working Group|WG)\.?$/i
const WHEN_LINE =
  /^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+\d{1,2}\s+[A-Za-z]+.*\b(?:UTC|GMT)\b/

function text(value, max) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .split('')
    .filter((ch) => {
      const code = ch.charCodeAt(0)
      return code === 9 || code === 10 || (code > 31 && code !== 127)
    })
    .join('')
    .replace(/[ \t]+$/gm, '')
    .trim()
    .slice(0, max)
}

function line(value, max) {
  return text(value, max).replace(/\s*\n+\s*/g, ' ')
}

export function defaultSignOff(groupName) {
  const name = String(groupName || '').trim()
  if (!name) return ''
  const label = /working group|\bWG\b/i.test(name)
    ? name
    : `${name} Working Group`
  return `— YOUNGO ${label.replace(/^YOUNGO\s+/i, '')}`
}

/** Validate the structured fields. Returns { ok, errors, value } (value null when unused). */
export function cleanLayout(input, { groupName = '' } = {}) {
  if (!input || typeof input !== 'object' || input.template === 'blank')
    return { ok: true, errors: {}, value: null }
  const errors = {}
  const hook = line(input.hook, LAYOUT_LIMITS.hook + 1)
  if (hook.length > LAYOUT_LIMITS.hook)
    errors.hook = `Keep the hook to ${LAYOUT_LIMITS.hook} characters.`
  const intro = text(input.intro, LAYOUT_LIMITS.intro + 1)
  if (intro.length > LAYOUT_LIMITS.intro)
    errors.intro = `Keep the intro to ${LAYOUT_LIMITS.intro} characters.`
  const closing = text(input.closing, LAYOUT_LIMITS.closing + 1)
  if (closing.length > LAYOUT_LIMITS.closing)
    errors.closing = `Keep the closing line to ${LAYOUT_LIMITS.closing} characters.`
  let signOff = line(input.signOff, LAYOUT_LIMITS.signOff + 1)
  if (signOff.length > LAYOUT_LIMITS.signOff)
    errors.signOff = `Keep the sign-off to ${LAYOUT_LIMITS.signOff} characters.`
  const rows = Array.isArray(input.agenda) ? input.agenda : []
  const agenda = []
  rows.forEach((row, index) => {
    const body = line(row?.text, LAYOUT_LIMITS.agendaText + 1)
    const emoji = String(row?.emoji ?? '').trim()
    if (!body && !emoji) return
    if (!body) {
      errors.agenda = `Agenda item ${index + 1} needs text.`
      return
    }
    if (body.length > LAYOUT_LIMITS.agendaText)
      errors.agenda = `Keep each agenda item to ${LAYOUT_LIMITS.agendaText} characters.`
    if (emoji && (emoji.length > LAYOUT_LIMITS.emoji || !PICTO.test(emoji)))
      errors.agenda = `Item ${index + 1}: use a single emoji, or leave it empty.`
    agenda.push({ emoji, text: body })
  })
  if (agenda.length > LAYOUT_LIMITS.agendaItems)
    errors.agenda = `Use at most ${LAYOUT_LIMITS.agendaItems} agenda items.`
  if (!hook && !intro && !agenda.length && !closing) {
    return { ok: Object.keys(errors).length === 0, errors, value: null }
  }
  if (!signOff) signOff = defaultSignOff(groupName)
  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: { template: 'energy', hook, intro, agenda, closing, signOff },
  }
}

/** "Sunday 6 December · 16:00–17:30 UTC (23:00 ICT)" */
export function whenLine(startsAt, endsAt, now = new Date()) {
  const part = (iso, timeZone, options) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      ...options,
    })
      .format(new Date(iso))
      .replace(/,/g, '')
  const clock = { hour: '2-digit', minute: '2-digit' }
  const year = new Date(startsAt).getUTCFullYear()
  const date = part(startsAt, 'UTC', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(year !== new Date(now).getUTCFullYear() ? { year: 'numeric' } : {}),
  })
  const range = endsAt
    ? `${part(startsAt, 'UTC', clock)}–${part(endsAt, 'UTC', clock)}`
    : part(startsAt, 'UTC', clock)
  const ictStart = part(startsAt, 'Asia/Bangkok', clock)
  const ictDay = part(startsAt, 'Asia/Bangkok', { day: 'numeric' })
  const utcDay = part(startsAt, 'UTC', { day: 'numeric' })
  const next =
    ictDay !== utcDay
      ? ` ${part(startsAt, 'Asia/Bangkok', { weekday: 'short', day: 'numeric', month: 'short' })}`
      : ''
  return `${date} · ${range} UTC (${ictStart} ICT${next})`
}

/**
 * Compose the public text. `when` is added for announcements only: the event
 * page already shows the date in its own details card.
 */
export function composeSessionText({ layout, extras = '', when = '' }) {
  const parts = []
  const add = (value) => value && parts.push(value)
  if (layout) {
    add(layout.hook)
    add(layout.intro)
    if (layout.agenda?.length)
      add(
        [
          AGENDA_HEADING,
          ...layout.agenda.map((a) =>
            a.emoji ? `${a.emoji} ${a.text}` : `• ${a.text}`,
          ),
        ].join('\n'),
      )
  }
  add(when)
  add(String(extras || '').trim())
  if (layout) add([layout.closing, layout.signOff].filter(Boolean).join('\n'))
  return parts.join('\n\n')
}

function bullet(lineText) {
  const emoji = LEADING_EMOJI.exec(lineText)
  if (emoji) return { emoji: emoji[1], text: lineText.slice(emoji[0].length) }
  const plain = PLAIN_BULLET.exec(lineText)
  if (plain) return { emoji: '', text: lineText.slice(plain[0].length) }
  return null
}

/**
 * Turn session text into display blocks.
 * Returns { rich, blocks }. When rich is false, render plain paragraphs.
 */
export function parseSessionText(source) {
  const paragraphs = String(source || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
  const blocks = []
  let agenda = false
  let signoff = false
  paragraphs.forEach((para, index) => {
    let lines = para.split('\n').map((l) => l.trim())
    if (
      index === 0 &&
      lines.length === 1 &&
      para.length <= 220 &&
      paragraphs.length >= 3
    ) {
      blocks.push({ type: 'hook', text: para })
      return
    }
    const items = lines.slice(1).map(bullet)
    if (
      lines.length >= 2 &&
      /[?:]$/.test(lines[0]) &&
      lines[0].length <= 80 &&
      items.every(Boolean)
    ) {
      agenda = true
      blocks.push({ type: 'agenda', title: lines[0], items })
      return
    }
    const all = lines.map(bullet)
    if (lines.length >= 2 && all.every(Boolean)) {
      agenda = true
      blocks.push({ type: 'agenda', title: '', items: all })
      return
    }
    if (lines.length === 1 && WHEN_LINE.test(lines[0])) {
      blocks.push({ type: 'when', text: lines[0] })
      return
    }
    let sign = null
    if (index === paragraphs.length - 1 && SIGNOFF_LINE.test(lines.at(-1))) {
      sign = lines.at(-1)
      lines = lines.slice(0, -1)
      signoff = true
    }
    if (lines.length) blocks.push({ type: 'para', text: lines.join('\n') })
    if (sign) blocks.push({ type: 'signoff', text: sign })
  })
  const rich = agenda || signoff
  return {
    rich,
    blocks: rich ? blocks : paragraphs.map((p) => ({ type: 'para', text: p })),
  }
}

/** First line of a template-style announcement, for the Home notice. */
export function hookOf(source) {
  const parsed = parseSessionText(source)
  if (!parsed.rich) return ''
  const first = parsed.blocks[0]
  return first?.type === 'hook' ? first.text : ''
}

const FORMAT_MARK = /([*_~])(\S(?:[^\n]*?\S)?)\1/g
const NOT_AGENDA =
  /^(?:date|time|when|where|venue|link|register|registration|zoom|rsvp|join)\b/i

/**
 * "Split into template": a simple heuristic for announcements pasted from
 * WhatsApp. The CP reviews every field before publishing.
 */
export function splitAnnouncement(source) {
  const raw = String(source || '')
    .replace(/\r\n?/g, '\n')
    .replace(FORMAT_MARK, '$2')
  const notes = []
  let registerUrl = ''
  const lines = []
  for (const original of raw.split('\n')) {
    const found = original.match(/https?:\/\/[^\s)>\]]+/)
    if (found) {
      registerUrl ||= found[0].replace(/[.,;]+$/, '')
      const rest = original
        .replace(found[0], '')
        .replace(/[:\s-]+$/, '')
        .trim()
      if (rest.length > 25 && !/^(?:register|link|join|sign)/i.test(rest))
        lines.push(rest)
      continue
    }
    lines.push(original.trim())
  }
  const hookIndex = lines.findIndex(Boolean)
  const layout = {
    template: 'energy',
    hook: '',
    intro: '',
    agenda: [],
    closing: '',
    signOff: '',
  }
  if (hookIndex < 0) return { layout, extras: '', registerUrl, notes }
  if (lines[hookIndex].length <= LAYOUT_LIMITS.hook) {
    layout.hook = lines[hookIndex]
    lines.splice(hookIndex, 1)
  }
  const before = []
  const after = []
  let seenAgenda = false
  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i]
    if (!current) {
      ;(seenAgenda ? after : before).push('')
      continue
    }
    const next = lines.slice(i + 1).find(Boolean)
    if (
      !seenAgenda &&
      next &&
      bullet(next) &&
      (/[?:]$/.test(current) || /agenda/i.test(current))
    )
      continue
    const item = bullet(current)
    if (item && NOT_AGENDA.test(item.text.replace(/^[^\p{L}]+/u, ''))) {
      notes.push(current)
      continue
    }
    if (item) {
      seenAgenda = true
      layout.agenda.push({ emoji: item.emoji, text: item.text })
      continue
    }
    if (SIGNOFF_LINE.test(current)) {
      layout.signOff = current.startsWith('—') ? current : `— ${current}`
      continue
    }
    if (/^(?:date|time|when)\b/i.test(current) || WHEN_LINE.test(current)) {
      notes.push(current)
      continue
    }
    ;(seenAgenda ? after : before).push(current)
  }
  const paragraphs = (rows) =>
    rows
      .join('\n')
      .split(/\n{2,}/)
      .map((p) => p.replace(/\n+/g, ' ').trim())
      .filter(Boolean)
  const intro = paragraphs(before)
  let used = 0
  const kept = []
  const overflow = []
  for (const p of intro) {
    if (used + p.length <= LAYOUT_LIMITS.intro) {
      kept.push(p)
      used += p.length + 2
    } else overflow.push(p)
  }
  layout.intro = kept.join('\n\n')
  const tail = paragraphs(after)
  const closing = tail.length ? tail.pop() : ''
  if (closing.length <= LAYOUT_LIMITS.closing) layout.closing = closing
  else tail.push(closing)
  layout.agenda = layout.agenda.slice(0, LAYOUT_LIMITS.agendaItems)
  return {
    layout,
    extras: [...overflow, ...tail].join('\n\n'),
    registerUrl,
    notes,
  }
}
