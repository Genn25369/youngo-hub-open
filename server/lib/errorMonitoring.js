// Construct a fresh allowlisted event. Never scrub by copying arbitrary input:
// errors/requests may contain passwords, bearer keys, bodies, SQL and profiles.
// Where the error was thrown and its database or system code. Both are matched
// against narrow patterns; the message itself is never read into the event.
function errorSource(error) {
  const code = String(error?.code ?? '')
  const frame = String(error?.stack ?? '')
    .split('\n')
    .filter((line) => /^\s+at /.test(line))
    .map(
      (line) =>
        line.match(/\/((?:server|shared)\/[\w./-]+\.(?:js|ts):\d+)/)?.[1],
    )
    .find(Boolean)
  return {
    ...(/^(?:[0-9A-Z]{5}|E[A-Z]{3,20})$/.test(code) ? { code } : {}),
    ...(frame ? { at: frame } : {}),
  }
}

export function errorMonitoringEvent(error, request) {
  const status =
    error?.type === 'entity.parse.failed'
      ? 400
      : error?.type === 'entity.too.large'
        ? 413
        : 500
  const path = typeof request?.path === 'string' ? request.path : ''
  const category = path.startsWith('/api/intelligence')
    ? 'intelligence'
    : path.startsWith('/api/member/mail')
      ? 'mail'
      : path.startsWith('/api/auth')
        ? 'auth'
        : path.startsWith('/api/pages/')
          ? 'public_page'
          : path.startsWith('/api/member/')
            ? 'member'
            : 'other'
  return {
    event: 'hub_error',
    category,
    method: [
      'GET',
      'POST',
      'PATCH',
      'PUT',
      'DELETE',
      'HEAD',
      'OPTIONS',
    ].includes(request?.method)
      ? request.method
      : 'OTHER',
    status,
    kind:
      status === 400
        ? 'invalid_json'
        : status === 413
          ? 'payload_too_large'
          : 'unexpected',
    ...(status === 500 ? errorSource(error) : {}),
  }
}

export function createErrorMonitor({
  enabled = false,
  sink = (event) => console.error(JSON.stringify(event)),
} = {}) {
  return (error, request) => {
    if (!enabled) return
    try {
      sink(errorMonitoringEvent(error, request))
    } catch {
      /* Monitoring cannot change request outcomes. */
    }
  }
}
