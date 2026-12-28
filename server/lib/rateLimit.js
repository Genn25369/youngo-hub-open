function requestKey(req) {
  return String(req.ip || req.socket?.remoteAddress || 'unknown')
}

export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 20,
  maxBuckets = 10_000,
  now = Date.now,
  key = requestKey,
  retryMessage = () => 'Too many requests. Please wait and try again.',
} = {}) {
  const buckets = new Map()

  return function rateLimit(req, res, next) {
    const timestamp = now()
    const id = key(req)

    if (!buckets.has(id) && buckets.size >= maxBuckets) {
      for (const [bucketId, bucket] of buckets) {
        if (bucket.resetAt <= timestamp) buckets.delete(bucketId)
      }
      while (buckets.size >= maxBuckets) {
        buckets.delete(buckets.keys().next().value)
      }
    }

    const current = buckets.get(id)
    const bucket =
      !current || current.resetAt <= timestamp
        ? { count: 0, resetAt: timestamp + windowMs }
        : current

    bucket.count += 1
    buckets.set(id, bucket)

    if (bucket.count <= max) {
      next()
      return
    }

    const retryAfter = Math.max(
      1,
      Math.ceil((bucket.resetAt - timestamp) / 1000),
    )
    res.set('Retry-After', String(retryAfter))
    res.status(429).json({
      error: {
        code: 'rate_limited',
        message: retryMessage(retryAfter),
      },
    })
  }
}

export function createRegistrationRateLimiter({ now = Date.now } = {}) {
  const windowMs = 60 * 60 * 1000
  const retryMessage = (seconds) => {
    const minutes = Math.ceil(seconds / 60)
    const unit = minutes === 1 ? 'minute' : 'minutes'
    return `Too many signup attempts. Keep this page open and try again in ${minutes} ${unit}.`
  }
  const perNetwork = createRateLimiter({ windowMs, max: 40, now, retryMessage })
  const perApplicant = createRateLimiter({
    windowMs,
    max: 8,
    now,
    retryMessage,
    key: (req) => {
      const email =
        typeof req.body?.email === 'string'
          ? req.body.email.trim().slice(0, 320).toLowerCase()
          : ''
      return JSON.stringify([requestKey(req), email])
    },
  })

  return (req, res, next) => {
    // Repeated attempts by one applicant stop counting against the shared budget.
    perApplicant(req, res, () => perNetwork(req, res, next))
  }
}
