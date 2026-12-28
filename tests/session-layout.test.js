import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AGENDA_HEADING,
  cleanLayout,
  composeSessionText,
  defaultSignOff,
  hookOf,
  parseSessionText,
  splitAnnouncement,
  whenLine,
} from '../shared/sessionLayout.js'
import { recentUpdates } from '../shared/homeUpdates.js'
import { validateSessionInput } from '../shared/cpSessions.js'

const ENERGY = `🎬 Did COP31 take us forward on energy… or send us back in time to square zero?

After two weeks of intense climate negotiations, where does the transition stand?

🔍 What's on the agenda?
⚡ Energy and related negotiation outcomes
🌍 Global electrification ambition and the 35×35 agenda
⚖️ Just Transition, Mitigation, Climate Finance, CTCN and Article 6

Whether you attended COP31 or followed it from afar, this is your opportunity.

See you in the future!
YOUNGO Energy Working Group`

test('the Energy debrief text parses into the template blocks', () => {
  const parsed = parseSessionText(ENERGY)
  assert.equal(parsed.rich, true)
  assert.deepEqual(
    parsed.blocks.map((b) => b.type),
    ['hook', 'para', 'agenda', 'para', 'para', 'signoff'],
  )
  const agenda = parsed.blocks.find((b) => b.type === 'agenda')
  assert.equal(agenda.items.length, 3)
  assert.equal(agenda.items[2].emoji, '⚖️')
  assert.match(hookOf(ENERGY), /^🎬 Did COP31/)
})

test('plain text keeps its plain paragraphs', () => {
  const parsed = parseSessionText(
    'Monthly call.\n\nWe meet to share updates.\n\nAll welcome.',
  )
  assert.equal(parsed.rich, false)
  assert.deepEqual(
    parsed.blocks.map((b) => b.type),
    ['para', 'para', 'para'],
  )
  assert.equal(hookOf('Monthly call.\n\nShort.'), '')
})

test('layout fields compose into the Energy shape and round-trip through the parser', () => {
  const { value, ok } = cleanLayout(
    {
      template: 'energy',
      hook: '🎬 A hook',
      intro: 'An intro that explains the session.',
      agenda: [
        { emoji: '⚡', text: 'First' },
        { emoji: '', text: 'Second' },
        { emoji: '', text: '' },
      ],
      closing: 'See you there!',
      signOff: '',
    },
    { groupName: 'Energy' },
  )
  assert.equal(ok, true)
  assert.equal(value.agenda.length, 2)
  assert.equal(value.signOff, '— YOUNGO Energy Working Group')
  const when = whenLine(
    '2026-12-06T16:00:00Z',
    '2026-12-06T17:30:00Z',
    new Date('2026-12-03'),
  )
  assert.equal(when, 'Sunday 6 December · 16:00–17:30 UTC (23:00 ICT)')
  const text = composeSessionText({ layout: value, extras: 'Extra.', when })
  assert.ok(text.includes(AGENDA_HEADING))
  assert.ok(text.includes('• Second'))
  const parsed = parseSessionText(text)
  assert.deepEqual(
    parsed.blocks.map((b) => b.type),
    ['hook', 'para', 'agenda', 'when', 'para', 'para', 'signoff'],
  )
  assert.equal(
    composeSessionText({ layout: null, extras: 'Only text.' }),
    'Only text.',
  )
  assert.equal(
    defaultSignOff('Mountains and Glaciers Working Group'),
    '— YOUNGO Mountains and Glaciers Working Group',
  )
})

test('template fields are validated', () => {
  assert.equal(cleanLayout({ template: 'blank', hook: 'x' }).value, null)
  const bad = cleanLayout({
    template: 'energy',
    hook: 'h'.repeat(300),
    agenda: [
      { emoji: 'abc', text: 'x' },
      { emoji: '⚡', text: '' },
    ],
  })
  assert.equal(bad.ok, false)
  assert.ok(bad.errors.hook)
  assert.ok(bad.errors.agenda)
  const nine = cleanLayout({
    template: 'energy',
    hook: 'h',
    agenda: Array.from({ length: 9 }, (_, i) => ({ emoji: '', text: `i${i}` })),
  })
  assert.ok(nine.errors.agenda)
  const now = new Date('2026-12-03T00:00:00Z')
  const tooLong = validateSessionInput(
    {
      title: 'Long one',
      date: '2026-12-06',
      time: '16:00',
      registerUrl: 'https://zoom.us/x',
      description: 'd'.repeat(1900),
      layout: { template: 'energy', hook: 'hook', intro: 'i'.repeat(800) },
    },
    { now, groupName: 'Energy' },
  )
  assert.ok(tooLong.errors.description)
  const legacy = validateSessionInput(
    {
      title: 'Legacy',
      date: '2026-12-06',
      time: '16:00',
      registerUrl: 'https://zoom.us/x',
      description: 'Plain.',
    },
    { now },
  )
  assert.equal(legacy.ok, true)
  assert.equal(legacy.value.layout, null)
})

test('"Split into template" turns a pasted WhatsApp announcement into fields to review', () => {
  const pasted = `*🎬 Join our debrief!*

We unpack what happened at COP31 and what comes next.

📅 Date: Sunday 6 December
🔍 What's on the agenda?
⚡ Energy outcomes
- Finance and Article 6
🚀 Road ahead

Register here: https://form.jotform.com/123

See you there!
YOUNGO Energy Working Group`
  const result = splitAnnouncement(pasted)
  assert.equal(result.layout.hook, '🎬 Join our debrief!')
  assert.match(result.layout.intro, /unpack what happened/)
  assert.deepEqual(
    result.layout.agenda.map((a) => [a.emoji, a.text]),
    [
      ['⚡', 'Energy outcomes'],
      ['', 'Finance and Article 6'],
      ['🚀', 'Road ahead'],
    ],
  )
  assert.equal(result.layout.closing, 'See you there!')
  assert.equal(result.layout.signOff, '— YOUNGO Energy Working Group')
  assert.equal(result.registerUrl, 'https://form.jotform.com/123')
  assert.deepEqual(result.notes, ['📅 Date: Sunday 6 December'])
  assert.equal(splitAnnouncement('').layout.hook, '')
})

test('Home updates carry the hook of template announcements only', () => {
  const [update] = recentUpdates(
    [
      {
        slug: 'a',
        title: 'T',
        body: ENERGY,
        publishedAt: '2026-12-02T00:00:00Z',
        pinned: false,
      },
    ],
    [],
    new Date('2026-12-03T00:00:00Z'),
  )
  assert.match(update.hook, /^🎬 Did COP31/)
})
