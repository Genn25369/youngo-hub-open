import test from 'node:test'
import assert from 'node:assert/strict'
import { subscribeSessionChanges } from '../src/lib/session.js'

test('cross-tab profile hints only invalidate identity changes and unsubscribe cleanly', (t) => {
  const listeners = new Set()
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      addEventListener: (type, listener) => {
        assert.equal(type, 'storage')
        listeners.add(listener)
      },
      removeEventListener: (type, listener) => {
        assert.equal(type, 'storage')
        listeners.delete(listener)
      },
    },
  })
  t.after(() => {
    if (previousWindow)
      Object.defineProperty(globalThis, 'window', previousWindow)
    else delete globalThis.window
  })
  const calls = []
  const unsubscribe = subscribeSessionChanges((...args) => calls.push(args))
  const emit = (key, before, after) => {
    for (const listener of listeners)
      listener({ key, oldValue: before, newValue: after })
  }
  emit('unrelated-setting', null, 'changed')
  emit(
    'youngo-hub:session-account',
    JSON.stringify({ id: 'member', role: 'member' }),
    JSON.stringify({ id: 'member', role: 'admin' }),
  )
  assert.equal(calls.length, 0)
  emit(
    'youngo-hub:session-account',
    JSON.stringify({ id: 'member' }),
    JSON.stringify({ id: 'other' }),
  )
  emit('youngo-hub:session-account', JSON.stringify({ id: 'other' }), null)
  emit('youngo-hub:session-account', null, JSON.stringify({ id: 'member' }))
  emit('youngo-hub:session-account', '{invalid', '{invalid-again')
  emit(null, null, null)
  assert.deepEqual(calls, [[], [], [], [], []])
  unsubscribe()
  emit('youngo-hub:session-account', null, JSON.stringify({ id: 'member' }))
  assert.equal(calls.length, 5)
  assert.equal(listeners.size, 0)
})
