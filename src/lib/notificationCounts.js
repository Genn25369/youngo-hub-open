import { useEffect, useSyncExternalStore } from 'react'
import { apiGet } from './api.js'

/**
 * Shared unread counter for the bell and the inbox. One store, one poll, so
 * several components never fetch the same count on their own.
 */
const POLL_MS = 60_000
let counts = { unread: 0, urgent: 0, loaded: false }
const listeners = new Set()
let timer = null
let inflight = null

function publish(next) {
  counts = { ...counts, ...next, loaded: true }
  for (const listener of listeners) listener()
}

export function setNotificationCounts({ unread, urgent }) {
  if (Number.isFinite(unread))
    publish({ unread, urgent: Number.isFinite(urgent) ? urgent : 0 })
}

export function refreshNotificationCounts() {
  if (inflight) return inflight
  inflight = apiGet('/member/notifications/unread-count')
    .then((data) => setNotificationCounts(data))
    .catch(() => {
      /* A failed poll keeps the last known count. */
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}

function start() {
  if (timer) return
  const tick = () => {
    if (document.visibilityState === 'visible') refreshNotificationCounts()
  }
  timer = setInterval(tick, POLL_MS)
  document.addEventListener('visibilitychange', tick)
  window.addEventListener('focus', tick)
  start.cleanup = () => {
    clearInterval(timer)
    timer = null
    document.removeEventListener('visibilitychange', tick)
    window.removeEventListener('focus', tick)
  }
}

function subscribe(listener) {
  listeners.add(listener)
  if (listeners.size === 1) start()
  return () => {
    listeners.delete(listener)
    if (!listeners.size) start.cleanup?.()
  }
}

export function useNotificationCounts({ enabled = true, refreshOn } = {}) {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => counts,
    () => counts,
  )
  useEffect(() => {
    if (enabled) refreshNotificationCounts()
  }, [enabled, refreshOn])
  return snapshot
}
