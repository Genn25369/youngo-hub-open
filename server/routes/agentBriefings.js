// Agent routes for WG negotiation briefings.
//
// Authenticated with a scoped briefing token (scope "briefing:submit"):
//   Authorization: Bearer yhb_...
// The content MCP forwards its tools here. Nothing here notifies anyone.
import { Router } from 'express'
import { createRateLimiter } from '../lib/rateLimit.js'
import {
  BRIEFING_SUBMIT_SCOPE,
  authenticateBriefingToken,
  hashBriefingToken,
} from '../lib/briefingAgentTokens.js'
import {
  agentSubmissionStatus,
  submitAgentBriefing,
} from '../lib/briefing/agentSubmit.js'
import { NEGOTIATION_WG_TRACKS } from '../lib/briefing/tracks.js'
import { buildResearchPack } from '../lib/briefing/researchPack.js'

export const agentBriefingsRouter = Router()

const limit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  key: (req) => hashBriefingToken(bearer(req)),
})

function bearer(req) {
  const header = String(req.headers.authorization || '')
  return header.startsWith('Bearer ') ? header.slice(7).trim() : ''
}

function sendError(res, error) {
  const status = error.status || 500
  if (status >= 500) console.error('agent briefing route failed:', error.code)
  res.status(status).json({
    error: {
      code: error.code || 'server_error',
      message:
        status >= 500
          ? 'Something went wrong. Please try again.'
          : error.message,
      ...(error.errors ? { errors: error.errors } : {}),
      ...(error.candidateId ? { candidateId: error.candidateId } : {}),
    },
  })
}

async function requireBriefingToken(req, res, next) {
  try {
    const token = await authenticateBriefingToken(
      bearer(req),
      BRIEFING_SUBMIT_SCOPE,
    )
    if (!token) {
      res.status(401).json({
        error: {
          code: 'briefing_token_invalid',
          message:
            'A valid briefing-submit token is required (Authorization: Bearer yhb_...).',
        },
      })
      return
    }
    req.briefingToken = token
    next()
  } catch (error) {
    sendError(res, error)
  }
}

agentBriefingsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
agentBriefingsRouter.use(limit)
agentBriefingsRouter.use(requireBriefingToken)

agentBriefingsRouter.get('/tracks', (req, res) => {
  const allowed = req.briefingToken.wg_slugs
  res.json({
    agent: req.briefingToken.agent_name,
    tracks: NEGOTIATION_WG_TRACKS.filter(
      (t) => !allowed?.length || allowed.includes(t.wgSlug),
    ),
  })
})

agentBriefingsRouter.post('/submit', async (req, res) => {
  try {
    const submission = req.body?.briefing ?? req.body
    const result = await submitAgentBriefing({
      submission,
      token: req.briefingToken,
    })
    res.status(result.duplicate ? 200 : 201).json(result)
  } catch (error) {
    sendError(res, error)
  }
})

agentBriefingsRouter.get('/submissions/:id', async (req, res) => {
  try {
    res.json(
      await agentSubmissionStatus({
        candidateId: req.params.id,
        token: req.briefingToken,
      }),
    )
  } catch (error) {
    sendError(res, error)
  }
})

agentBriefingsRouter.get('/research/:wg', async (req, res) => {
  try {
    const allowed = req.briefingToken.wg_slugs
    if (allowed?.length && !allowed.includes(req.params.wg)) {
      res.status(403).json({
        error: {
          code: 'wg_not_allowed',
          message: `This token cannot research ${req.params.wg}.`,
        },
      })
      return
    }
    const since = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.since || ''))
      ? String(req.query.since)
      : undefined
    res.json(await buildResearchPack({ wgSlug: req.params.wg, since }))
  } catch (error) {
    sendError(res, error)
  }
})
