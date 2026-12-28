import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  commitDistance,
  dragIntent,
  pointerVelocity,
  resistedOffset,
  startsAtEdge,
  swipeOutcome,
} from '../shared/actionPointSwipe.js'

describe('Action points swipe logic', () => {
  const width = 390

  it('ignores drags that start at the left screen edge', () => {
    assert.equal(startsAtEdge(4), true)
    assert.equal(startsAtEdge(16), true)
    assert.equal(startsAtEdge(40), false)
  })

  it('locks to horizontal only on clear horizontal intent', () => {
    assert.equal(dragIntent(6, 2), null)
    assert.equal(dragIntent(14, 4), 'horizontal')
    assert.equal(dragIntent(-14, 4), 'horizontal')
    assert.equal(dragIntent(12, 10), null)
    assert.equal(dragIntent(4, 20), 'vertical')
    assert.equal(dragIntent(14, 14), 'vertical')
  })

  it('follows the finger, then rubber-bands past the limit', () => {
    assert.equal(resistedOffset(80, width), 80)
    const far = resistedOffset(600, width)
    assert.ok(far < 600 && far > width * 0.85)
    assert.ok(resistedOffset(-600, width) < 0)
  })

  it('commits past about 38% of the width', () => {
    assert.ok(Math.abs(commitDistance(width) - width * 0.38) < 0.001)
    assert.equal(swipeOutcome(width * 0.3, width, 0), null)
    assert.equal(swipeOutcome(width * 0.4, width, 0), 'done')
    assert.equal(swipeOutcome(-width * 0.4, width, 0), 'archive')
  })

  it('commits a fast flick, but not a slow short drag', () => {
    assert.equal(swipeOutcome(60, width, 0.8), 'done')
    assert.equal(swipeOutcome(-60, width, -0.8), 'archive')
    assert.equal(swipeOutcome(60, width, 0.2), null)
    assert.equal(swipeOutcome(20, width, 1.2), null)
    assert.equal(swipeOutcome(60, width, -0.9), null)
  })

  it('reads velocity from recent samples', () => {
    const v = pointerVelocity([
      { x: 0, t: 0 },
      { x: 10, t: 50 },
      { x: 60, t: 100 },
    ])
    assert.ok(Math.abs(v - 0.6) < 1e-9)
    assert.equal(pointerVelocity([]), 0)
  })
})

describe('Action points archive storage', () => {
  it('keys archived items per account, like done', async () => {
    const fs = await import('node:fs')
    const src = fs.readFileSync(
      new URL('../src/pages/ActionPoints.jsx', import.meta.url),
      'utf8',
    )
    assert.match(src, /youngo\.actionPoints\.archived\.' \+ accountKey/)
    assert.match(src, /youngo\.actionPoints\.done\.' \+ accountKey/)
    assert.match(src, /Archived \(/)
  })
})
