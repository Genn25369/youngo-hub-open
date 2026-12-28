import { Router } from 'express'
import { createRateLimiter } from '../lib/rateLimit.js'
import { hashAgentKey, tokensEqual } from '../lib/agentKeys.js'
import { callAgentTool } from '../lib/agentGateway.js'

export const agentGatewayRouter = Router()

const callLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  key: (req) => hashAgentKey(String(req.headers['x-youngo-key'] || '')),
})

function serviceToken(req) {
  const header = String(req.headers.authorization || '')
  if (!header.startsWith('Bearer ')) return ''
  return header.slice('Bearer '.length).trim()
}

function authorizedService(req) {
  const expected = String(process.env.HUB_AGENT_GATEWAY_TOKEN || '')
  return tokensEqual(serviceToken(req), expected)
}

agentGatewayRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

agentGatewayRouter.post('/call', callLimit, async (req, res) => {
  if (!authorizedService(req)) {
    res.status(401).json({
      error: { code: 'gateway_unauthorized', message: 'Unauthorized.' },
    })
    return
  }
  const size = Buffer.byteLength(JSON.stringify(req.body || {}))
  if (size > 32 * 1024) {
    res.status(413).json({
      error: {
        code: 'payload_too_large',
        message: 'Request body is too large.',
      },
    })
    return
  }
  const secret = String(req.headers['x-youngo-key'] || '').trim()
  try {
    const result = await callAgentTool({
      tool: String(req.body?.tool || ''),
      args: req.body?.arguments || {},
      secret,
    })
    res.json(result)
  } catch (error) {
    const status = error.status || 500
    if (status >= 500) console.error('agent gateway failed:', error.message)
    res.status(status).json({
      error: {
        code: error.code || 'server_error',
        message:
          status >= 500
            ? 'Something went wrong. Please try again.'
            : error.message,
      },
    })
  }
})
