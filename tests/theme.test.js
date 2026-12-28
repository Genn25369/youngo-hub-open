import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_THEME,
  SYSTEM_THEME_QUERY,
  applyTheme,
  systemTheme,
  watchSystemTheme,
  chooseTheme,
  themePreference,
  THEME_STORAGE_KEY,
} from '../src/lib/theme.js'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

test('the device colour preference supplies the default theme', () => {
  assert.equal(DEFAULT_THEME, 'light')
  assert.equal(SYSTEM_THEME_QUERY, '(prefers-color-scheme: dark)')
  assert.equal(systemTheme(undefined), 'light')
  assert.equal(systemTheme({ matches: false }), 'light')
  assert.equal(systemTheme({ matches: true }), 'dark')
})

test('explicit appearance survives reload and device changes, and syncs across tabs', () => {
  const values = new Map()
  const storage = {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
  }
  const root = { dataset: {}, ownerDocument: null }
  const listeners = {}
  const media = {
    matches: false,
    addEventListener: (_, fn) => {
      listeners.device = fn
    },
    removeEventListener() {},
  }
  const events = {
    addEventListener: (_, fn) => {
      listeners.storage = fn
    },
    removeEventListener() {},
  }
  const stop = watchSystemTheme({ root, storage, media, events })
  assert.equal(root.dataset.theme, 'light')
  chooseTheme('dark', { root, storage })
  assert.equal(themePreference(storage), 'dark')
  listeners.device()
  assert.equal(
    root.dataset.theme,
    'dark',
    'device changes must preserve an explicit selection',
  )
  const reloadedRoot = { dataset: {}, ownerDocument: null }
  watchSystemTheme({ root: reloadedRoot, storage, media, events: null })()
  assert.equal(reloadedRoot.dataset.theme, 'dark')
  values.set(THEME_STORAGE_KEY, 'light')
  listeners.storage({ key: THEME_STORAGE_KEY })
  assert.equal(root.dataset.theme, 'light')
  values.delete(THEME_STORAGE_KEY)
  media.matches = true
  listeners.storage({ key: null })
  assert.equal(
    root.dataset.theme,
    'dark',
    'clearing the preference restores device appearance',
  )
  stop()
})

test('appearance remains usable when preference storage is blocked or invalid', () => {
  const storage = {
    getItem() {
      throw new Error('blocked')
    },
    setItem() {
      throw new Error('blocked')
    },
  }
  const root = { dataset: {}, ownerDocument: null }
  assert.equal(themePreference(storage), null)
  assert.equal(chooseTheme('dark', { root, storage }), 'dark')
  assert.equal(root.dataset.theme, 'dark')
  assert.equal(themePreference({ getItem: () => 'invalid' }), null)
})

test('first paint agrees with the runtime for saved and device appearances', () => {
  const script = readFileSync(
    new URL('../public/theme-init.js', import.meta.url),
    'utf8',
  )
  for (const saved of [null, 'dark', 'light', 'invalid']) {
    for (const matches of [false, true]) {
      const document = {
        documentElement: { dataset: {} },
        querySelector: () => null,
      }
      const localStorage = { getItem: () => saved }
      runInNewContext(script, {
        document,
        localStorage,
        window: { matchMedia: () => ({ matches }) },
      })
      assert.equal(
        document.documentElement.dataset.theme,
        themePreference(localStorage) || systemTheme({ matches }),
      )
    }
  }
})

test('applyTheme updates the root colour mode', () => {
  const root = { dataset: {}, ownerDocument: null }
  assert.equal(applyTheme('dark', root), 'dark')
  assert.equal(root.dataset.theme, 'dark')
  assert.equal(applyTheme('unsupported', root), 'light')
  assert.equal(root.dataset.theme, 'light')
})

test('theme watcher follows device changes and cleans up its listener', () => {
  let changeListener
  let removedListener
  const media = {
    matches: false,
    addEventListener: (type, listener) => {
      assert.equal(type, 'change')
      changeListener = listener
    },
    removeEventListener: (type, listener) => {
      assert.equal(type, 'change')
      removedListener = listener
    },
  }
  const root = { dataset: {}, ownerDocument: null }
  const stop = watchSystemTheme({ root, media })
  assert.equal(root.dataset.theme, 'light')

  media.matches = true
  changeListener()
  assert.equal(root.dataset.theme, 'dark')

  stop()
  assert.equal(removedListener, changeListener)
})
