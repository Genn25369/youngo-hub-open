// Browsers word a failed page download differently: Chrome, Firefox, Safari,
// then Vite's own stylesheet preload.
const LOAD_FAILURES = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /unable to preload css/i,
]

/** True when a page's own files could not be downloaded, usually after a release. */
export function isLoadError(error) {
  const message = String(error?.message || error || '')
  return LOAD_FAILURES.some((pattern) => pattern.test(message))
}
