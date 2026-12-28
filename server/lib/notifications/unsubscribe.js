import { createHmac, timingSafeEqual } from 'node:crypto'
import { appOrigin } from '../config.js'
import { OPTIONAL_EMAIL_CATEGORIES } from './store.js'

function secret(env) {
  const value = String(env.EMAIL_UNSUBSCRIBE_SECRET || '').trim()
  if (value) return value
  if (env.NODE_ENV === 'production') {
    throw new Error('EMAIL_UNSUBSCRIBE_SECRET is required in production.')
  }
  return 'youngo-development-unsubscribe-secret'
}

function signature(payload, env) {
  return createHmac('sha256', secret(env)).update(payload).digest('base64url')
}

function tokenFor(body, env) {
  const payload = Buffer.from(JSON.stringify(body)).toString('base64url')
  return `${payload}.${signature(payload, env)}`
}

function readPayload(token, env) {
  const [payload, supplied] = String(token || '').split('.')
  if (!payload || !supplied || String(token).split('.').length !== 2)
    return null
  const expected = signature(payload, env)
  const left = Buffer.from(supplied)
  const right = Buffer.from(expected)
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString())
  } catch {
    return null
  }
}

export function createUnsubscribeToken(accountId, category, env = process.env) {
  if (!OPTIONAL_EMAIL_CATEGORIES.includes(category))
    throw new Error('Invalid unsubscribe category.')
  return tokenFor({ v: 1, accountId: String(accountId), category }, env)
}

export function createExternalUnsubscribeToken(
  destinationId,
  category,
  env = process.env,
) {
  if (!OPTIONAL_EMAIL_CATEGORIES.includes(category))
    throw new Error('Invalid unsubscribe category.')
  if (!destinationId) throw new Error('Invalid unsubscribe destination.')
  return tokenFor({ v: 2, destinationId: String(destinationId), category }, env)
}

// v3: every YOUNGO constituency mailing to one protected destination.
export function createConstituencyUnsubscribeToken(
  destinationId,
  env = process.env,
) {
  if (!destinationId) throw new Error('Invalid unsubscribe destination.')
  return tokenFor(
    { v: 3, destinationId: String(destinationId), scope: 'constituency' },
    env,
  )
}

export function readUnsubscribeToken(token, env = process.env) {
  const parsed = readPayload(token, env)
  if (
    parsed?.v === 3 &&
    parsed.scope === 'constituency' &&
    typeof parsed.destinationId === 'string' &&
    parsed.destinationId
  )
    return { v: 3, destinationId: parsed.destinationId, scope: 'constituency' }
  if (!parsed || !OPTIONAL_EMAIL_CATEGORIES.includes(parsed.category))
    return null
  if (parsed.v === 1 && parsed.accountId)
    return {
      v: 1,
      accountId: String(parsed.accountId),
      category: parsed.category,
    }
  if (parsed.v === 2 && parsed.destinationId)
    return {
      v: 2,
      destinationId: String(parsed.destinationId),
      category: parsed.category,
    }
  return null
}

export function verifyUnsubscribeToken(token, env = process.env) {
  const parsed = readUnsubscribeToken(token, env)
  if (!parsed || parsed.v !== 1) return null
  return { accountId: parsed.accountId, category: parsed.category }
}

export function unsubscribeUrl(accountId, category, env = process.env) {
  const token = createUnsubscribeToken(accountId, category, env)
  return `${appOrigin(env)}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`
}

export function externalUnsubscribeUrl(
  destinationId,
  category,
  env = process.env,
) {
  const token = createExternalUnsubscribeToken(destinationId, category, env)
  return `${appOrigin(env)}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`
}

export function constituencyUnsubscribeUrl(destinationId, env = process.env) {
  const token = createConstituencyUnsubscribeToken(destinationId, env)
  return `${appOrigin(env)}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`
}
