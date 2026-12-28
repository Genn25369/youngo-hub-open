import { Router } from 'express'
import {
  addSourceVersion,
  applyCandidate,
  getBriefing,
  listCandidates,
  listUpdates,
  proposeUpdate,
  registerSource,
  reviewCandidate,
} from '../../lib/collectiveBrain.js'
import {
  getBriefingDraft,
  resetBriefingDraft,
  saveBriefingDraft,
} from '../../lib/briefingEdits.js'
import {
  ingestApprovedText,
  issueJobGrant,
  revokeJobGrant,
} from '../../lib/collectiveIngest.js'
import { requireAccount, requireVerified, sendRouteError } from './guards.js'

export const router = Router()

function sendError(res, error) {
  if (error?.code === 'collective_brain_unavailable') {
    res.status(503).json({
      error: {
        code: 'collective_brain_unavailable',
        message: error.message || 'Collective brain is unavailable.',
      },
    })
    return true
  }
  return sendRouteError(res, error)
}

async function verifiedAccount(req, res) {
  const account = await requireAccount(req, res)
  if (!account || !requireVerified(req, res)) return null
  return account
}

router.get('/collective/:wg/briefing', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    res.json(
      await getBriefing({
        wgSlug: req.params.wg,
        actorAccountId: account.id,
      }),
    )
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.get('/collective/:wg/candidates', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    res.json(
      await listCandidates({
        wgSlug: req.params.wg,
        actorAccountId: account.id,
      }),
    )
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.get('/collective/:wg/updates', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    res.json(
      await listUpdates({
        wgSlug: req.params.wg,
        actorAccountId: account.id,
      }),
    )
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.post('/collective/:wg/sources', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    const source = await registerSource({
      wgSlug: req.params.wg,
      title: req.body?.title,
      audience: req.body?.audience,
      ownerAccountId: account.id,
    })
    res.status(201).json(source)
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.post('/collective/:wg/sources/:sourceId/versions', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    const version = await addSourceVersion({
      wgSlug: req.params.wg,
      sourceId: req.params.sourceId,
      title: req.body?.title,
      body: req.body?.body,
      passages: req.body?.passages,
      actorAccountId: account.id,
    })
    res.status(201).json(version)
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.post('/collective/:wg/grants', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    const grant = await issueJobGrant({
      wgSlug: req.params.wg,
      serviceName: req.body?.serviceName,
      ownerAccountId: account.id,
      expiresAt: req.body?.expiresAt,
    })
    res.status(201).json(grant)
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.post('/collective/grants/:id/revoke', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    res.json(
      await revokeJobGrant({
        grantId: req.params.id,
        actorAccountId: account.id,
        reason: req.body?.reason,
      }),
    )
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.post('/collective/grants/:id/ingest', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    const job = await ingestApprovedText({
      grantId: req.params.id,
      actorAccountId: account.id,
      title: req.body?.title,
      body: req.body?.body,
      reportingPeriod: req.body?.reportingPeriod,
      idempotencyKey: req.body?.idempotencyKey,
      audience: req.body?.audience,
    })
    res.status(201).json(job)
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.post('/collective/:wg/candidates', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    const candidate = await proposeUpdate({
      wgSlug: req.params.wg,
      baseVersionId: req.body?.baseVersionId,
      reportingPeriod: req.body?.reportingPeriod,
      claims: req.body?.claims,
      workItems: req.body?.workItems,
      idempotencyKey: req.body?.idempotencyKey,
      actorAccountId: account.id,
      agentKeyId: null,
    })
    res.status(201).json(candidate)
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.post('/collective/candidates/:id/review', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    const reviewed = await reviewCandidate({
      candidateId: req.params.id,
      decision: req.body?.decision,
      actorAccountId: account.id,
    })
    res.json(reviewed)
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.post('/collective/candidates/:id/apply', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    const applied = await applyCandidate({
      candidateId: req.params.id,
      actorAccountId: account.id,
    })
    res.json(applied)
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.get('/collective/candidates/:id/briefing', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    res.json(
      await getBriefingDraft({
        candidateId: req.params.id,
        actorAccountId: account.id,
      }),
    )
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.put('/collective/candidates/:id/briefing', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    res.json(
      await saveBriefingDraft({
        candidateId: req.params.id,
        actorAccountId: account.id,
        briefing: req.body?.briefing,
        expectedRevision: req.body?.expectedRevision,
      }),
    )
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})

router.post('/collective/candidates/:id/briefing/reset', async (req, res) => {
  const account = await verifiedAccount(req, res)
  if (!account) return
  try {
    res.json(
      await resetBriefingDraft({
        candidateId: req.params.id,
        actorAccountId: account.id,
      }),
    )
  } catch (error) {
    if (!sendError(res, error)) throw error
  }
})
