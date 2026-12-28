export function emailConfigured(env = process.env) {
  const enabled = String(env.EMAIL_ENABLED || '').toLowerCase()
  if (
    enabled === 'false' ||
    (env.NODE_ENV === 'production' && enabled !== 'true')
  )
    return false
  return Boolean(
    String(env.SMTP_HOST || '').trim() && String(env.EMAIL_FROM || '').trim(),
  )
}

export function pushConfigured(env = process.env) {
  return Boolean(
    String(env.VAPID_PUBLIC_KEY || '').trim() &&
    String(env.VAPID_PRIVATE_KEY || '').trim(),
  )
}

export function workerConfigured(env = process.env) {
  if (String(env.NOTIFICATIONS_WORKER_DISABLED || '').toLowerCase() === 'true')
    return false
  if (String(env.NOTIFICATIONS_WORKER_ENABLED || '').toLowerCase() === 'true')
    return true
  return emailConfigured(env) || pushConfigured(env)
}
