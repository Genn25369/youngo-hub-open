import assert from 'node:assert/strict'
import test from 'node:test'
import {
  describeNotificationUrl,
  groupNotifications,
  notificationPreviewText,
  parseNotificationBody,
} from '../src/lib/notificationText.js'

test('parseNotificationBody turns raw YOUNGO and external URLs into clean labelled links', () => {
  const text =
    'See the call: https://www.youngohub.org/groups/gender. Also check https://www.youngohub.org/groups/just-transition and https://unfccc.int/process-and-meetings.'
  const { tokens, links } = parseNotificationBody(text)

  assert.equal(links.length, 3)
  assert.deepEqual(links[0], {
    href: '/groups/gender',
    label: 'Women & Gender WG',
    internal: true,
    raw: 'https://www.youngohub.org/groups/gender',
  })
  assert.deepEqual(links[1], {
    href: '/groups/just-transition',
    label: 'Just Transition WG',
    internal: true,
    raw: 'https://www.youngohub.org/groups/just-transition',
  })
  assert.equal(links[2].internal, false)
  assert.equal(links[2].href, 'https://unfccc.int/process-and-meetings')
  assert.equal(links[2].label, 'unfccc.int/process-and-meetings')

  // Trailing punctuation stays outside the URL token.
  assert.ok(tokens.some((t) => t.type === 'text' && t.value.startsWith('.')))
})

test('notificationPreviewText replaces ugly raw URLs with readable labels', () => {
  const preview = notificationPreviewText(
    'Consultation open until 22 Dec. https://www.youngohub.org/groups/gender',
  )
  assert.equal(preview, 'Consultation open until 22 Dec. Women & Gender WG')
  assert.equal(preview.includes('https://'), false)
})

test('describeNotificationUrl handles unknown working groups and external paths gracefully', () => {
  const wg = describeNotificationUrl(
    'https://www.youngohub.org/groups/oceans-voice',
  )
  assert.equal(wg.internal, true)
  assert.equal(wg.href, '/groups/oceans-voice')
  assert.equal(wg.label, 'Oceans Voice WG')
})

test('groupNotifications pins action points above Today and Earlier', () => {
  const now = new Date('2026-12-17T22:00:00Z').getTime()
  const items = [
    {
      id: '1',
      category: 'announcement',
      createdAt: '2026-12-17T15:00:00Z',
    },
    {
      id: '2',
      category: 'action_point',
      createdAt: '2026-12-15T10:00:00Z',
    },
    {
      id: '3',
      category: 'announcement',
      createdAt: '2026-12-15T09:00:00Z',
    },
  ]

  const groups = groupNotifications(items, { now })
  assert.deepEqual(
    groups.map((g) => [g.key, g.items.map((i) => i.id)]),
    [
      ['action', ['2']],
      ['today', ['1']],
      ['earlier', ['3']],
    ],
  )
})
