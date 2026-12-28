/**
 * Pure gesture maths for notification rows, shared by the UI and unit tests.
 * Swipe right toggles read/unread; swipe left dismisses.
 */
export const SWIPE = {
  lockDistance: 8,
  reveal: 88,
  commitRatio: 0.5,
  minCommit: 140,
  flickVelocity: 0.6,
}

/** Lock to 'x' or 'y' once movement passes lockDistance; null while undecided. */
export function lockDirection(dx, dy, threshold = SWIPE.lockDistance) {
  if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return null
  return Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
}

/** Rubber-band resistance past the reveal width so the row never runs away. */
export function resist(dx, width) {
  const limit = Math.max(width, 1)
  const sign = Math.sign(dx)
  const abs = Math.abs(dx)
  if (abs <= limit * 0.6) return dx
  const extra = abs - limit * 0.6
  return sign * (limit * 0.6 + extra * 0.45)
}

export function commitDistance(width) {
  return Math.max(SWIPE.minCommit, width * SWIPE.commitRatio)
}

/**
 * Decide what a released horizontal swipe does.
 * Returns 'toggle-read' | 'dismiss' | 'open-left' | 'open-right' | 'close'.
 */
export function resolveSwipe({ dx, velocity = 0, width }) {
  const commit = commitDistance(width)
  const flick = Math.abs(velocity) >= SWIPE.flickVelocity
  if (
    dx > 0 &&
    (dx >= commit || (flick && velocity > 0 && dx > SWIPE.reveal / 2))
  ) {
    return 'toggle-read'
  }
  if (
    dx < 0 &&
    (-dx >= commit || (flick && velocity < 0 && -dx > SWIPE.reveal / 2))
  ) {
    return 'dismiss'
  }
  if (dx >= SWIPE.reveal / 2) return 'open-right'
  if (-dx >= SWIPE.reveal / 2) return 'open-left'
  return 'close'
}

/** Sheet drag-down: close when dragged far enough or flicked down. */
export function shouldCloseSheet({ dy, velocity = 0, height = 600 }) {
  if (dy <= 0) return false
  return dy > Math.min(140, height * 0.25) || (velocity > 0.5 && dy > 24)
}

export function haptic(ms = 10) {
  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      navigator.vibrate(ms)
    }
  } catch {
    /* haptics are best-effort */
  }
}
