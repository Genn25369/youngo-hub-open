import { Router } from 'express'
import { verifyPassword } from '../../lib/password.js'
import { findAccountById } from '../../lib/accounts.js'
import { getPool } from '../../lib/db.js'
import {
  createAgentKey,
  decideConnector,
  hitAgentKeyLimit,
  listAgentKeys,
  publicMcpUrl,
  revokeOwnAgentKey,
} from '../../lib/agentKeys.js'
import { toolsFor } from '../../lib/agentGateway.js'
import { requireAccount } from './guards.js'

export const router = Router()

function sendError(res, error) {
  const status = error.status || 500
  res.status(status).json({
    error: {
      code: error.code || 'server_error',
      ...(error.gate ? { gate: error.gate } : {}),
      message: error.message || 'Something went wrong. Please try again.',
    },
  })
}

async function confirmedAccount(req, res) {
  const session = await requireAccount(req, res)
  if (!session) return null
  if (!getPool()) {
    res.status(503).json({
      error: {
        code: 'agent_keys_unavailable',
        message: 'Agent keys need the Hub database.',
      },
    })
    return null
  }
  const account = await findAccountById(session.id)
  const decision = decideConnector(account)
  if (!decision.ok) {
    res.status(403).json({
      error: {
        code: 'not_eligible',
        gate: decision.gate,
        message: 'This account cannot connect an agent.',
      },
    })
    return null
  }
  return account
}

router.get('/agent', async (req, res) => {
  try {
    const session = await requireAccount(req, res)
    if (!session) return
    const account = (await findAccountById(session.id)) || session
    const decision = decideConnector(account)
    const keys = getPool() && decision.ok ? await listAgentKeys(account.id) : []
    res.json({
      eligible: decision.ok,
      gate: decision.gate,
      connectorRole: decision.connectorRole,
      claims: decision.claims,
      tools: toolsFor(decision),
      mcpUrl: publicMcpUrl(),
      passwordChangeRequired: Boolean(
        account.must_change_password || account.mustChangePassword,
      ),
      keysUnavailable: !getPool(),
      keys,
    })
  } catch (error) {
    sendError(res, error)
  }
})

router.get('/agent/keys', async (req, res) => {
  try {
    const account = await confirmedAccount(req, res)
    if (!account) return
    const keys = await listAgentKeys(account.id)
    const decision = decideConnector(account)
    res.json({
      connectorRole: decision.connectorRole,
      claims: decision.claims,
      keys,
    })
  } catch (error) {
    sendError(res, error)
  }
})

router.post('/agent/keys', async (req, res) => {
  try {
    const account = await confirmedAccount(req, res)
    if (!account) return
    if (hitAgentKeyLimit(`create:${account.id}`, 5, 60 * 60 * 1000)) {
      res.status(429).json({
        error: {
          code: 'rate_limited',
          message: 'Too many requests. Please wait and try again.',
        },
      })
      return
    }
    const password = String(req.body?.currentPassword || '')
    const ok = await verifyPassword(
      password,
      account.password_salt,
      account.password_hash,
    )
    if (!ok) {
      res.status(400).json({
        error: {
          code: 'validation',
          message: 'Current password is incorrect.',
          fields: { currentPassword: 'Current password is incorrect.' },
        },
      })
      return
    }
    const created = await createAgentKey(account.id)
    res.status(201).json(created)
  } catch (error) {
    sendError(res, error)
  }
})

router.post('/agent/keys/:id/revoke', async (req, res) => {
  try {
    const account = await confirmedAccount(req, res)
    if (!account) return
    if (hitAgentKeyLimit(`revoke:${account.id}`, 10, 60 * 60 * 1000)) {
      res.status(429).json({
        error: {
          code: 'rate_limited',
          message: 'Too many requests. Please wait and try again.',
        },
      })
      return
    }
    const password = String(req.body?.currentPassword || '')
    const ok = await verifyPassword(
      password,
      account.password_salt,
      account.password_hash,
    )
    if (!ok) {
      res.status(400).json({
        error: {
          code: 'validation',
          message: 'Current password is incorrect.',
          fields: { currentPassword: 'Current password is incorrect.' },
        },
      })
      return
    }
    const keyId = String(req.params.id || '')
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        keyId,
      )
    ) {
      res.status(404).json({
        error: { code: 'not_found', message: 'Key not found.' },
      })
      return
    }
    await revokeOwnAgentKey(account.id, keyId)
    res.json({ ok: true })
  } catch (error) {
    sendError(res, error)
  }
})
