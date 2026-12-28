import { Router } from 'express'
import { requireAccount, requireVerified } from './guards.js'
import {
  addComment,
  buildExport,
  clearDemo,
  createProposal,
  deleteOwnProposal,
  deleteResponse,
  flagItem,
  getOverview,
  listCallPoints,
  listProposals,
  listRoles,
  loadDemo,
  logCallPoint,
  moderate,
  moderationQueue,
  saveCall,
  saveResponse,
  saveTags,
  setAttendeeCount,
  setRole,
  setRsvp,
  setVote,
  updateCycle,
} from '../../lib/youngo2027.js'

export const router = Router()
const base = '/youngo-2027'

function send(res, error) {
  const status = error.status || 500
  if (status >= 500) console.error('youngo-2027:', error.message)
  res.status(status).json({
    error: {
      code: error.code || 'server_error',
      message:
        status >= 500
          ? 'YOUNGO 2027 could not complete that. Try again.'
          : error.message,
      fields: error.fields,
    },
  })
}

// Every route requires a signed-in account; the service checks the phase and
// the per-cycle role for each action.
function handle(fn, status = 200) {
  return async (req, res) => {
    const account = await requireAccount(req, res)
    if (!account || !requireVerified(req, res)) return
    try {
      res.status(status).json(await fn(account, req))
    } catch (error) {
      send(res, error)
    }
  }
}

router.get(
  base,
  handle((account) => getOverview(account)),
)
router.put(
  `${base}/tags`,
  handle((account, req) => saveTags(account, req.body || {})),
)
router.put(
  `${base}/response`,
  handle((account, req) => saveResponse(account, req.body || {})),
)
router.delete(
  `${base}/response`,
  handle((account) => deleteResponse(account)),
)

router.get(
  `${base}/proposals`,
  handle((account, req) =>
    listProposals(account, {
      sort: String(req.query.sort || 'top'),
      area: String(req.query.area || ''),
    }),
  ),
)
router.post(
  `${base}/proposals`,
  handle(
    async (account, req) => ({
      proposal: await createProposal(account, req.body || {}),
    }),
    201,
  ),
)
router.delete(
  `${base}/proposals/:id`,
  handle((account, req) => deleteOwnProposal(account, req.params.id)),
)
router.put(
  `${base}/proposals/:id/vote`,
  handle((account, req) => setVote(account, req.params.id, true)),
)
router.delete(
  `${base}/proposals/:id/vote`,
  handle((account, req) => setVote(account, req.params.id, false)),
)
router.post(
  `${base}/proposals/:id/comments`,
  handle(
    async (account, req) => ({
      comment: await addComment(account, req.params.id, req.body || {}),
    }),
    201,
  ),
)
router.post(
  `${base}/flags`,
  handle((account, req) =>
    flagItem(
      account,
      String(req.body?.targetType || ''),
      String(req.body?.targetId || ''),
      req.body?.reason,
    ),
  ),
)

router.get(
  `${base}/moderation`,
  handle((account) => moderationQueue(account)),
)
router.post(
  `${base}/moderation`,
  handle((account, req) =>
    moderate(
      account,
      String(req.body?.targetType || ''),
      String(req.body?.targetId || ''),
      String(req.body?.action || ''),
      req.body?.note,
    ),
  ),
)

router.put(
  `${base}/calls/:id/rsvp`,
  handle((account, req) => setRsvp(account, req.params.id, true)),
)
router.delete(
  `${base}/calls/:id/rsvp`,
  handle((account, req) => setRsvp(account, req.params.id, false)),
)
router.post(
  `${base}/calls`,
  handle((account, req) => saveCall(account, null, req.body || {}), 201),
)
router.patch(
  `${base}/calls/:id`,
  handle((account, req) => saveCall(account, req.params.id, req.body || {})),
)
router.get(
  `${base}/calls/:id/points`,
  handle((account, req) => listCallPoints(account, req.params.id)),
)
router.post(
  `${base}/calls/:id/points`,
  handle(
    (account, req) => logCallPoint(account, req.params.id, req.body || {}),
    201,
  ),
)
router.put(
  `${base}/calls/:id/attendees`,
  handle((account, req) =>
    setAttendeeCount(account, req.params.id, req.body?.count),
  ),
)

router.patch(
  `${base}/cycle`,
  handle((account, req) => updateCycle(account, req.body || {})),
)
router.get(
  `${base}/roles`,
  handle((account) => listRoles(account)),
)
router.post(
  `${base}/roles`,
  handle((account, req) => setRole(account, req.body || {})),
)
router.post(
  `${base}/demo`,
  handle((account, req) => loadDemo(account, req.body || {})),
)
router.post(
  `${base}/demo/clear`,
  handle((account, req) => clearDemo(account, req.body || {})),
)

router.get(`${base}/export`, async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account || !requireVerified(req, res)) return
  try {
    const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv'
    const file = await buildExport(account, format)
    res.set('Content-Type', file.contentType)
    res.set('Content-Disposition', `attachment; filename="${file.filename}"`)
    res.send(file.body)
  } catch (error) {
    send(res, error)
  }
})
