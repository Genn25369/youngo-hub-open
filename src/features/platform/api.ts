import { useCallback, useEffect, useState } from 'react'
import { apiGet, apiPost, apiPatch } from '../../lib/api.js'

export const get = <T>(path: string): Promise<T> => apiGet(`/platform${path}`)
export const post = (path: string, body: unknown = {}) =>
  apiPost(`/platform${path}`, body)
export const patch = (path: string, body: unknown) =>
  apiPatch(`/platform${path}`, body)
export function usePlatform<T>(path: string) {
  const [state, setState] = useState<{
    path: string
    data: T | null
    error: string
    loading: boolean
  }>({ path, data: null, error: '', loading: true })
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => setRevision((n) => n + 1), [])
  useEffect(() => {
    let active = true
    setState((previous) => ({
      path,
      data: previous.path === path ? previous.data : null,
      error: '',
      loading: true,
    }))
    get<T>(path)
      .then((value) => {
        if (active) setState({ path, data: value, error: '', loading: false })
      })
      .catch((error) => {
        if (active)
          setState({
            path,
            data: null,
            error:
              error instanceof Error
                ? error.message
                : 'Could not load the workspace.',
            loading: false,
          })
      })
    return () => {
      active = false
    }
  }, [path, revision])
  // Route changes must hide the preceding record before the next effect runs.
  return state.path === path
    ? { data: state.data, error: state.error, loading: state.loading, reload }
    : { data: null, error: '', loading: true, reload }
}
export function values(form: HTMLFormElement): Record<string, unknown> {
  const result: Record<string, unknown> = Object.fromEntries(new FormData(form))
  for (const name of [
    'version',
    'snapHours',
    'electorateSize',
    'votesFor',
    'votesAgainst',
    'vetoOrganisations',
    'vetoGlobalSouth',
    'vetoBodies',
  ])
    if (result[name] !== undefined && result[name] !== '')
      result[name] = Number(result[name])
  for (const name of [
    'startsAt',
    'endsAt',
    'dueAt',
    'reviewDueAt',
    'followUpAt',
    'renewalDueAt',
  ])
    if (typeof result[name] === 'string' && result[name])
      result[name] = new Date(result[name]).toISOString()
  return result
}
export { formatDateTime as formatDate } from '../../lib/dateTime.js'
