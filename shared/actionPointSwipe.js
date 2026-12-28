// Swipe-to-complete / swipe-to-archive logic for Action points rows.
// Pure functions so the thresholds can be unit tested.

export const EDGE_GUARD_PX = 16
export const LOCK_PX = 10
export const LOCK_RATIO = 1.5
export const COMMIT_FRACTION = 0.38
export const FLICK_VELOCITY = 0.5 // px per ms
export const FLICK_MIN_PX = 40
export const MAX_FRACTION = 0.85

/** Starts within the left screen edge belong to the iOS back-swipe. */
export function startsAtEdge(clientX, edge = EDGE_GUARD_PX) {
  return clientX <= edge
}

/**
 * Decide what a drag is once it has moved: 'horizontal', 'vertical' or null
 * while it is still too small to tell.
 */
export function dragIntent(dx, dy) {
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  if (ax < LOCK_PX && ay < LOCK_PX) return null
  if (ax > LOCK_PX && ax > ay * LOCK_RATIO) return 'horizontal'
  if (ay >= ax) return 'vertical'
  return null
}

/** The row follows the finger, with rubber-banding past the limit. */
export function resistedOffset(dx, width) {
  const limit = width * MAX_FRACTION
  const ax = Math.abs(dx)
  if (ax <= limit) return dx
  const extra = ax - limit
  const eased = limit + (extra * 0.35) / (1 + extra / width)
  return Math.sign(dx) * eased
}

export function commitDistance(width) {
  return width * COMMIT_FRACTION
}

export function pastThreshold(dx, width) {
  return Math.abs(dx) >= commitDistance(width)
}

/**
 * On release: 'done' (right), 'archive' (left) or null to spring back.
 * Commits past ~38% of the width, or on a fast flick in the same direction.
 */
export function swipeOutcome(dx, width, velocity) {
  if (!dx) return null
  const flick =
    Math.abs(velocity) >= FLICK_VELOCITY &&
    Math.abs(dx) >= FLICK_MIN_PX &&
    Math.sign(velocity) === Math.sign(dx)
  if (!pastThreshold(dx, width) && !flick) return null
  return dx > 0 ? 'done' : 'archive'
}

/** Velocity in px/ms from recent pointer samples [{x, t}]. */
export function pointerVelocity(samples) {
  if (!samples || samples.length < 2) return 0
  const last = samples[samples.length - 1]
  let first = samples[0]
  for (const s of samples) {
    if (last.t - s.t <= 100) {
      first = s
      break
    }
  }
  const dt = last.t - first.t
  return dt > 0 ? (last.x - first.x) / dt : 0
}

export function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}
