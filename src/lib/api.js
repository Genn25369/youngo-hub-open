import { useEffect, useState } from 'react'
import { clearSession } from './session.js'
import { createPublicReadDeduper } from './publicRead.js'
import { parseRetryAfter } from '../../shared/retryAfter.js'

// The browser sends the HttpOnly session cookie; no token is stored in JS.
async function request(
  path,
  { method = 'GET', credentials = 'same-origin', ...options } = {},
) {
  const res = await fetch(`/api${path}`, {
    ...options,
    method,
    credentials,
  })
  const data = await res.json().catch((error) => {
    // Reads require JSON. Mutations may return an empty success response.
    if (res.ok && method === 'GET') throw error
    return {}
  })
  if (!res.ok) {
    if (res.status === 401 && method === 'GET' && path === '/auth/me') {
      clearSession()
    }
    const error = new Error(
      data?.error?.message || `Request failed (${res.status})`,
    )
    error.status = res.status
    error.code = data?.error?.code
    error.gate = data?.error?.gate
    error.fields = data?.error?.fields
    // Seconds the server asked us to wait (429/503), or null if it did not say.
    error.retryAfter = parseRetryAfter(res.headers?.get?.('Retry-After'))
    throw error
  }
  return data
}

export function apiGet(path) {
  return request(path)
}

export const apiPublicGet = createPublicReadDeduper((path) =>
  request(path, { credentials: 'omit', cache: 'no-store' }),
)

export function apiPost(path, body, extraHeaders = {}) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
    body: JSON.stringify(body ?? {}),
  })
}

export function apiPatch(path, body) {
  return request(path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })
}

export function apiPut(path, body) {
  return request(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })
}

export function apiPutFile(path, file) {
  return request(path, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': file.type },
  })
}

export function apiPostFile(path, file, headers = {}) {
  return request(path, {
    method: 'POST',
    body: file,
    headers: { 'Content-Type': file.type, ...headers },
  })
}

export function apiDelete(path) {
  return request(path, { method: 'DELETE' })
}

// Fetch state for independently rendered sections, including retry support.
export function useApi(path, deps = [], { publicRead = false } = {}) {
  const matches = (value) =>
    value.path === path &&
    value.publicRead === publicRead &&
    value.deps.length === deps.length &&
    value.deps.every((dependency, index) => Object.is(dependency, deps[index]))
  const [state, setState] = useState({
    path,
    publicRead,
    deps: [...deps],
    data: null,
    error: null,
    loading: true,
  })
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    let alive = true
    setState((previous) => ({
      path,
      publicRead,
      deps: [...deps],
      data: matches(previous) ? previous.data : null,
      loading: true,
      error: null,
    }))
    ;(publicRead ? apiPublicGet(path) : apiGet(path))
      .then(
        (data) =>
          alive &&
          setState({
            path,
            publicRead,
            deps: [...deps],
            data,
            error: null,
            loading: false,
          }),
      )
      .catch(
        (error) =>
          alive &&
          setState({
            path,
            publicRead,
            deps: [...deps],
            data: null,
            error:
              error instanceof Error
                ? error.message
                : 'Could not load this information.',
            loading: false,
          }),
      )
    return () => {
      alive = false
    }
  }, [path, nonce, publicRead, ...deps])
  return {
    ...(matches(state)
      ? { data: state.data, error: state.error, loading: state.loading }
      : { data: null, error: null, loading: true }),
    retry: () => setNonce((n) => n + 1),
  }
}
