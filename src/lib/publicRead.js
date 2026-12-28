// Only in-flight, credential-free requests to these public documents are shared.
// Results are never cached: the next read sees publication/withdrawal immediately.
export function createPublicReadDeduper(read) {
  const pending = new Map()
  const allowed = new Set([
    '/pages/faq',
    '/pages/contact',
    '/representation',
    '/youngo-2027',
    // Reviewed public actions; read without cookies so caches stay public.
    '/this-week',
  ])
  return (path) => {
    const representationRound = /^\/representation\/[a-z0-9-]{2,80}$/.test(path)
    if (!allowed.has(path) && !representationRound)
      return Promise.reject(
        new Error('This read is outside the public document pilot.'),
      )
    if (pending.has(path)) return pending.get(path)
    const request = Promise.resolve().then(() => read(path))
    pending.set(path, request)
    const clear = () => {
      if (pending.get(path) === request) pending.delete(path)
    }
    request.then(clear, clear)
    return request
  }
}
