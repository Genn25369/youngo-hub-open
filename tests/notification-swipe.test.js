import test from 'node:test'
import assert from 'node:assert/strict'
import {
  commitDistance,
  lockDirection,
  resolveSwipe,
  shouldCloseSheet,
} from '../src/lib/notificationSwipe.js'
import { groupNotifications } from '../src/lib/notificationText.js'

test('direction locks to the dominant axis after the first movement', () => {
  assert.equal(lockDirection(3, 4), null)
  assert.equal(lockDirection(12, 4), 'x')
  assert.equal(lockDirection(-12, 4), 'x')
  assert.equal(lockDirection(4, 14), 'y')
})

test('partial swipes reveal actions and full swipes or flicks commit', () => {
  const width = 390
  assert.equal(commitDistance(width), 195)
  assert.equal(resolveSwipe({ dx: 60, width }), 'open-right')
  assert.equal(resolveSwipe({ dx: -60, width }), 'open-left')
  assert.equal(resolveSwipe({ dx: 20, width }), 'close')
  assert.equal(resolveSwipe({ dx: 210, width }), 'toggle-read')
  assert.equal(resolveSwipe({ dx: -210, width }), 'dismiss')
  assert.equal(resolveSwipe({ dx: 70, velocity: 0.9, width }), 'toggle-read')
  assert.equal(resolveSwipe({ dx: -70, velocity: -0.9, width }), 'dismiss')
})

test('sheet closes on a long drag down or a downward flick', () => {
  assert.equal(shouldCloseSheet({ dy: 40, velocity: 0 }), false)
  assert.equal(shouldCloseSheet({ dy: 180, velocity: 0 }), true)
  assert.equal(shouldCloseSheet({ dy: 40, velocity: 0.8 }), true)
  assert.equal(shouldCloseSheet({ dy: -50, velocity: -1 }), false)
})

test('groupNotifications splits calendar days into Today, Yesterday and Earlier', () => {
  const now = new Date(2026, 11, 17, 9, 0).getTime()
  const items = [
    {
      id: 'a',
      category: 'announcement',
      createdAt: new Date(2026, 11, 17, 1).toISOString(),
    },
    {
      id: 'b',
      category: 'announcement',
      createdAt: new Date(2026, 11, 16, 23).toISOString(),
    },
    {
      id: 'c',
      category: 'announcement',
      createdAt: new Date(2026, 11, 16, 0, 30).toISOString(),
    },
    {
      id: 'd',
      category: 'announcement',
      createdAt: new Date(2026, 11, 14, 12).toISOString(),
    },
  ]
  assert.deepEqual(
    groupNotifications(items, { now }).map((g) => [
      g.key,
      g.items.map((i) => i.id),
    ]),
    [
      ['today', ['a']],
      ['yesterday', ['b', 'c']],
      ['earlier', ['d']],
    ],
  )
})
