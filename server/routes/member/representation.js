import { Router } from 'express'
import { requireAccount, requireVerified } from './guards.js'
import {
  acceptRoleInvite,
  accessFor,
  applyToSelection,
  confirmClaim,
  createClaim,
  createMeeting,
  createRoleInvite,
  createSelection,
  decideSelection,
  denyClaim,
  endClaim,
  fileMeeting,
  listClaimQueue,
  listMeetings,
  listMyClaims,
  listSelectionDesk,
  returnClaim,
  setSelectionStatus,
  updateAction,
  updateStandingNote,
} from '../../lib/representation.js'

export const router = Router()

async function member(req, res) {
  const account = await requireAccount(req, res)
  if (!account) return null
  if (!requireVerified(req, res)) return null
  return account
}

function send(res, error) {
  const status = error.status || 500
  if (status >= 500) console.error('representation:', error.message)
  res.status(status).json({
    error: {
      code: error.code || 'server_error',
      message:
        status >= 500
          ? 'Something went wrong. Please try again.'
          : error.message,
      ...(error.fields ? { fields: error.fields } : {}),
    },
  })
}

router.get('/representation/access', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.json(await accessFor(account))
  } catch (error) {
    send(res, error)
  }
})

router.get('/roles', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    const [claims, queue, access] = await Promise.all([
      listMyClaims(account.id),
      listClaimQueue(account),
      accessFor(account),
    ])
    res.json({ claims, queue, access })
  } catch (error) {
    send(res, error)
  }
})

router.post('/roles', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.status(201).json(await createClaim(account, req.body || {}))
  } catch (error) {
    send(res, error)
  }
})

router.post('/roles/:id/confirm', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.json(await confirmClaim(account, req.params.id))
  } catch (error) {
    send(res, error)
  }
})

router.post('/roles/:id/return', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.json(await returnClaim(account, req.params.id, req.body?.note))
  } catch (error) {
    send(res, error)
  }
})

router.post('/roles/:id/deny', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.json(await denyClaim(account, req.params.id, req.body?.note))
  } catch (error) {
    send(res, error)
  }
})

router.post('/roles/:id/end', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.json(await endClaim(account, req.params.id, req.body?.reason))
  } catch (error) {
    send(res, error)
  }
})

router.post('/role-invites', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.status(201).json(await createRoleInvite(account, req.body || {}))
  } catch (error) {
    send(res, error)
  }
})

router.post('/role-invites/:token/accept', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.json(await acceptRoleInvite(account, req.params.token))
  } catch (error) {
    send(res, error)
  }
})

router.get('/meetings', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    const [meetings, access] = await Promise.all([
      listMeetings(account),
      accessFor(account),
    ])
    res.json({ meetings, access })
  } catch (error) {
    send(res, error)
  }
})

router.post('/meetings', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    const id = await createMeeting(account, req.body || {}, { draft: true })
    res.status(201).json({ id })
  } catch (error) {
    send(res, error)
  }
})

router.post('/meetings/:id/file', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.json(await fileMeeting(account, req.params.id))
  } catch (error) {
    send(res, error)
  }
})

router.post('/meeting-actions/:id', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.json(await updateAction(account, req.params.id, req.body || {}))
  } catch (error) {
    send(res, error)
  }
})

router.get('/selections', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    const [rounds, access] = await Promise.all([
      listSelectionDesk(account),
      accessFor(account),
    ])
    res.json({ rounds, access })
  } catch (error) {
    send(res, error)
  }
})

router.post('/selections', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res
      .status(201)
      .json(await createSelection(account, req.body || {}, { published: true }))
  } catch (error) {
    send(res, error)
  }
})

router.post('/selections/:id/status', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.json(
      await setSelectionStatus(
        account,
        req.params.id,
        req.body?.status,
        req.body?.withdrawReason,
      ),
    )
  } catch (error) {
    send(res, error)
  }
})

router.post('/selections/:id/apply', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.json(await applyToSelection(account, req.params.id))
  } catch (error) {
    send(res, error)
  }
})

router.post('/selections/:id/decide', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.json(await decideSelection(account, req.params.id, req.body || {}))
  } catch (error) {
    send(res, error)
  }
})

router.put('/representation/note', async (req, res) => {
  try {
    const account = await member(req, res)
    if (!account) return
    res.json(await updateStandingNote(account, req.body?.body))
  } catch (error) {
    send(res, error)
  }
})
