const THEMES = new Set(['light', 'dark'])
export const SYSTEM_THEME_QUERY = '(prefers-color-scheme: dark)'
export const THEME_STORAGE_KEY = 'youngo-hub:theme-override'

// Follow the device until the member explicitly chooses an appearance.
export const DEFAULT_THEME = 'light'

function themeStorage() {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

export function themePreference(storage = themeStorage()) {
  try {
    const saved = storage?.getItem(THEME_STORAGE_KEY)
    return THEMES.has(saved) ? saved : null
  } catch {
    return null
  }
}

export function chooseTheme(
  theme,
  {
    root = globalThis.document?.documentElement,
    storage = themeStorage(),
  } = {},
) {
  const next = THEMES.has(theme) ? theme : DEFAULT_THEME
  try {
    storage?.setItem(THEME_STORAGE_KEY, next)
  } catch {
    // The control still works for this page when storage is unavailable.
  }
  return applyTheme(next, root)
}

export function systemTheme(media) {
  return media?.matches ? 'dark' : DEFAULT_THEME
}

export function applyTheme(theme, root = document.documentElement) {
  const next = THEMES.has(theme) ? theme : DEFAULT_THEME
  root.dataset.theme = next
  root.ownerDocument
    ?.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', next === 'dark' ? '#0A0F0C' : '#F5F9F6')
  return next
}

export function watchSystemTheme({
  root = globalThis.document?.documentElement,
  media = globalThis.matchMedia?.(SYSTEM_THEME_QUERY),
  storage = themeStorage(),
  events = globalThis.window,
} = {}) {
  if (!root) return () => {}

  const update = () =>
    applyTheme(themePreference(storage) || systemTheme(media), root)
  const storageChanged = (event) => {
    if (event.key === THEME_STORAGE_KEY || event.key === null) update()
  }
  update()
  media?.addEventListener?.('change', update)
  events?.addEventListener?.('storage', storageChanged)

  return () => {
    media?.removeEventListener?.('change', update)
    events?.removeEventListener?.('storage', storageChanged)
  }
}
