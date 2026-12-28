import { useEffect } from 'react'
import { apiPost } from './api.js'
import { pageKey } from '../../shared/usage.js'

let off = false
let lastDay = ''

const today = () => new Date().toISOString().slice(0, 10)

/** Tell the Hub which kind of page was opened. Never the address itself. */
export async function reportView(path, post = apiPost) {
  const page = pageKey(path)
  if (off || !page) return
  lastDay = today()
  try {
    const result = await post('/member/usage/view', { page })
    if (result?.enabled === false) off = true
  } catch {
    // Counting is optional; the member's page must not notice a failure.
  }
}

export function useUsage(path, accountId) {
  useEffect(() => {
    if (!accountId) return undefined
    if (document.visibilityState === 'visible') reportView(path)
    // An installed app or open tab can stay on one page for days. Count the
    // first return on a new day.
    const returned = () => {
      if (document.visibilityState === 'visible' && lastDay !== today())
        reportView(path)
    }
    document.addEventListener('visibilitychange', returned)
    return () => document.removeEventListener('visibilitychange', returned)
  }, [path, accountId])
}
