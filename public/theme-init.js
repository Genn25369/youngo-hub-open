;(() => {
  const storageKey = 'youngo-hub:theme-override'
  let saved = null

  try {
    saved = localStorage.getItem(storageKey)
  } catch {
    // Storage may be unavailable in privacy-restricted contexts.
  }

  // Match the runtime before the first paint to avoid a light/dark flash.
  const theme =
    saved === 'dark' || saved === 'light'
      ? saved
      : window.matchMedia?.('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'

  document.documentElement.dataset.theme = theme
  // Warm member register is the safe default; the Shell promotes operational
  // routes to the dense 'mission' surface on mount.
  document.documentElement.dataset.surface = 'member'
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#0A0F0C' : '#F5F9F6')
})()
