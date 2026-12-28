// Membership and GYS policy team workspaces.
import { Router } from 'express'
import {
  requireAccount,
  requireGysManager,
  requireTeam,
  sendRouteError,
  updateMembershipLifecycle,
} from './guards.js'
import { findAccountById, publicAccount } from '../../lib/accounts.js'
import { recordAudit } from '../../lib/audit.js'
import {
  createGysContribution,
  getGysWorkflow,
  importGysContributionsFromCsv,
  setGysCycleStatus,
  updateGysContribution,
} from '../../lib/gysWorkflow.js'
import {
  createGysUpdate,
  getGysPageWorkspace,
  saveGysPage,
  updateGysUpdate,
} from '../../lib/gysPublic.js'
import { previewCsvImport } from '../../lib/gysImport.js'
import { queryMembershipQueue } from '../../lib/membershipQueue.js'
import { unfcccListCheck } from '../../lib/unfcccAdmitted.js'
import {
  closeGuardianEnquiry,
  listOpenGuardianEnquiries,
} from '../../lib/guardianEnquiries.js'
import { listMemberProfileSummaries } from '../../lib/memberProfiles.js'
import {
  listLatestAppealsForAccounts,
  readAppealProof,
  reviewAppeal,
} from '../../lib/membershipAppeals.js'
import { listCouncil, listSubmissions } from '../../lib/store.js'
import { getPool } from '../../lib/db.js'
import { getAccessProfile } from '../../lib/access.js'
import {
  canViewVerifiedMembers,
  listVerifiedMembers,
} from '../../lib/verifiedMembers.js'
import { scopedActiveCouncil } from '../../modules/platform/service.ts'

export const router = Router()

router.get('/team/membership/overview', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireTeam(req, res, 'membership_team'))) return
  const { items, ...queue } = await queryMembershipQueue({
    view: req.query.view,
    search: req.query.search,
    page: req.query.page,
    pageSize: req.query.pageSize,
  })
  const profiles = await listMemberProfileSummaries(items)
  const appeals = await listLatestAppealsForAccounts(
    items.map((item) => item.id),
  )
  const guardianEnquiries = await listOpenGuardianEnquiries()
  res.json({
    ...queue,
    items: items.map((item) => ({
      ...item,
      profile: profiles.get(item.id),
      appeal: appeals.get(item.id) || null,
      unfcccCheck:
        item.entityType === 'organization'
          ? unfcccListCheck({
              name: item.organizationName || item.name,
              website: item.application.orgWebsite,
              claimsAdmission:
                item.isUnfcccAdmitted ||
                item.organizationType === 'unfccc_admitted',
            })
          : null,
    })),
    guardianEnquiries,
  })
})

// Verified membership list (the owner, 16 Dec 2026): admins and the Membership
// Team only. Unlike the rest of /team/membership, platform admins are allowed
// here without holding the team role. Read-only.
router.get('/team/membership/verified-list', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  const access = await getAccessProfile(account)
  if (!canViewVerifiedMembers(account, access))
    return res.status(403).json({
      error: {
        code: 'forbidden',
        message:
          'The verified membership list is available to admins and the Membership Team only.',
      },
    })
  try {
    res.json(
      await listVerifiedMembers({
        status: req.query.status === 'removed' ? 'removed' : 'current',
        search: req.query.search,
        page: req.query.page,
        pageSize: req.query.pageSize,
      }),
    )
  } catch (error) {
    if (!sendRouteError(res, error)) throw error
  }
})

router.post(
  '/team/membership/guardian-enquiries/:id/close',
  async (req, res) => {
    const account = await requireAccount(req, res)
    if (!account) return
    if (!(await requireTeam(req, res, 'membership_team'))) return
    const deleted = await closeGuardianEnquiry(req.params.id)
    if (!deleted) {
      return res.status(404).json({
        error: {
          code: 'not_found',
          message: 'That guardian request is no longer open.',
        },
      })
    }
    await recordAudit({
      actorId: account.id,
      action: 'guardian_enquiry.closed',
      targetType: 'guardian_enquiry',
      targetId: req.params.id,
      after: { deleted: true },
      requestId: req.requestId,
    })
    res.json({ ok: true })
  },
)

router.patch('/team/membership/accounts/:id/status', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireTeam(req, res, 'membership_team'))) return
  try {
    const result = await updateMembershipLifecycle({
      actor: account,
      targetId: req.params.id,
      body: req.body,
    })
    await recordAudit({
      actorId: account.id,
      action: 'membership.status_changed',
      targetType: 'account',
      targetId: req.params.id,
      before: result.before,
      after: result.updated,
      reason: result.reason,
      requestId: req.requestId,
    })
    res.json({ account: result.updated, emailSent: result.emailSent })
  } catch (error) {
    if (!sendRouteError(res, error)) throw error
  }
})

router.get('/team/membership/appeals/:id/proof', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireTeam(req, res, 'membership_team'))) return
  const proof = await readAppealProof(req.params.id)
  if (!proof) {
    return res.status(404).json({
      error: { code: 'not_found', message: 'Appeal proof not found.' },
    })
  }
  res.set('Content-Type', proof.proof_content_type)
  res.set('Content-Length', String(proof.proof_byte_size))
  res.set('Cache-Control', 'private, no-store')
  res.send(proof.proof_bytes)
})

router.post('/team/membership/appeals/:id/review', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireTeam(req, res, 'membership_team'))) return
  try {
    const appeal = await reviewAppeal({
      id: req.params.id,
      decision: req.body?.decision,
      note: req.body?.note,
      reviewerId: account.id,
    })
    if (!appeal) {
      return res.status(404).json({
        error: { code: 'not_found', message: 'Appeal not found.' },
      })
    }
    let updated = null
    let emailSent = null
    if (appeal.status === 'granted') {
      const target = publicAccount(await findAccountById(appeal.accountId))
      const result = await updateMembershipLifecycle({
        actor: account,
        targetId: appeal.accountId,
        body: {
          status: target?.coursePassedAt ? 'active' : 'registered',
          reason: req.body?.note,
        },
      })
      updated = result.updated
      emailSent = result.emailSent
    }
    await recordAudit({
      actorId: account.id,
      action:
        appeal.status === 'granted'
          ? 'membership.appeal_granted'
          : 'membership.appeal_upheld',
      targetType: 'membership_appeal',
      targetId: appeal.id,
      after: { status: appeal.status, accountId: appeal.accountId },
      reason: req.body?.note,
      requestId: req.requestId,
    })
    res.json({ appeal, account: updated, emailSent })
  } catch (error) {
    if (sendRouteError(res, error)) return
    if (error.status) {
      return res.status(error.status).json({
        error: { code: error.code, message: error.message },
      })
    }
    throw error
  }
})

router.get('/team/gys/overview', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireGysManager(req, res))) return
  const page = await getGysPageWorkspace()
  const workflow = await getGysWorkflow()
  const publicGys = page.publicGys
  res.json({
    current: {
      ...(workflow.cycle || {}),
      ...(publicGys?.current || {}),
    },
    process: publicGys?.process || [],
    priorities: publicGys?.priorities || [],
    archive: publicGys?.archive || [],
    page: publicGys?.current || null,
    updates: page.updates,
    contributions: workflow.contributions,
    statuses: workflow.statuses,
    synthesis: workflow.synthesis,
    formUrl: publicGys?.current?.inputsUrl || '',
    submissions: listSubmissions('open'),
    decisions: getPool()
      ? await scopedActiveCouncil(account)
      : listCouncil('active'),
  })
})

router.post('/team/gys/inputs/preview', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireGysManager(req, res))) return
  const preview = previewCsvImport(req.body?.csvText, req.body?.columnMap)
  if (!preview.ok) {
    return res.status(400).json({
      error: { code: 'validation', message: preview.error },
    })
  }
  res.json(preview)
})

router.post('/team/gys/inputs/import', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireGysManager(req, res))) return
  try {
    const workflow = await getGysWorkflow()
    const result = await importGysContributionsFromCsv({
      csvText: req.body?.csvText,
      columnMap: req.body?.columnMap,
      authorId: account.id,
    })
    await recordAudit({
      actorId: account.id,
      action: 'gys.inputs_imported',
      targetType: 'gys_cycle',
      targetId: workflow.cycle?.id,
      after: {
        imported: result.imported,
        skipped: result.skipped,
        errors: result.errors.length,
      },
      requestId: req.requestId,
    })
    res.status(201).json(result)
  } catch (error) {
    if (error.code === 'validation')
      return res
        .status(400)
        .json({ error: { code: error.code, message: error.message } })
    throw error
  }
})

router.patch('/team/gys/cycle', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireGysManager(req, res))) return
  try {
    const cycle = await setGysCycleStatus(String(req.body?.status || ''))
    if (!cycle)
      return res.status(404).json({
        error: { code: 'not_found', message: 'No active GYS cycle.' },
      })
    await recordAudit({
      actorId: account.id,
      action: 'gys.cycle_status_changed',
      targetType: 'gys_cycle',
      targetId: cycle.id,
      after: cycle,
      requestId: req.requestId,
    })
    res.json({ cycle })
  } catch (error) {
    if (error.code === 'validation')
      return res
        .status(400)
        .json({ error: { code: error.code, message: error.message } })
    throw error
  }
})

router.post('/team/gys/contributions', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireGysManager(req, res))) return
  try {
    const contribution = await createGysContribution({
      ...req.body,
      authorId: account.id,
    })
    await recordAudit({
      actorId: account.id,
      action: 'gys.contribution_created',
      targetType: 'gys_contribution',
      targetId: contribution.id,
      after: contribution,
      requestId: req.requestId,
    })
    res.status(201).json({ contribution })
  } catch (error) {
    if (error.code === 'validation')
      return res
        .status(400)
        .json({ error: { code: error.code, message: error.message } })
    throw error
  }
})

router.patch('/team/gys/contributions/:id', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireGysManager(req, res))) return
  try {
    const result = await updateGysContribution({
      id: req.params.id,
      status: String(req.body?.status || ''),
      reviewerId: req.body?.reviewerId,
      actorId: account.id,
      note: req.body?.note,
      decision: req.body?.decision,
    })
    if (!result)
      return res.status(404).json({
        error: { code: 'not_found', message: 'Contribution not found.' },
      })
    await recordAudit({
      actorId: account.id,
      action: 'gys.contribution_status_changed',
      targetType: 'gys_contribution',
      targetId: req.params.id,
      before: result.before,
      after: result.contribution,
      reason: req.body?.note,
      requestId: req.requestId,
    })
    res.json(result)
  } catch (error) {
    if (error.code === 'validation')
      return res
        .status(400)
        .json({ error: { code: error.code, message: error.message } })
    throw error
  }
})

router.patch('/team/gys/page', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireGysManager(req, res))) return
  try {
    const result = await saveGysPage({
      page: req.body?.page || req.body,
      actorId: account.id,
    })
    await recordAudit({
      actorId: account.id,
      action: 'gys.page_published',
      targetType: 'gys_cycle',
      targetId: result.cycle?.id,
      before: { page: result.before },
      after: { page: result.cycle?.page },
      requestId: req.requestId,
    })
    res.json(result)
  } catch (error) {
    if (error.code === 'validation' || error.code === 'not_found')
      return res.status(error.code === 'not_found' ? 404 : 400).json({
        error: {
          code: error.code,
          message: error.message,
          fields: error.fields,
        },
      })
    throw error
  }
})

router.post('/team/gys/updates', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireGysManager(req, res))) return
  try {
    const update = await createGysUpdate({ ...req.body, actorId: account.id })
    await recordAudit({
      actorId: account.id,
      action: 'gys.update_published',
      targetType: 'gys_update',
      targetId: update.id,
      after: update,
      requestId: req.requestId,
    })
    res.status(201).json({ update })
  } catch (error) {
    if (error.code === 'validation' || error.code === 'not_found')
      return res.status(error.code === 'not_found' ? 404 : 400).json({
        error: {
          code: error.code,
          message: error.message,
          fields: error.fields,
        },
      })
    throw error
  }
})

router.patch('/team/gys/updates/:id', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  if (!(await requireGysManager(req, res))) return
  try {
    const result = await updateGysUpdate({
      id: req.params.id,
      title: req.body?.title,
      body: req.body?.body,
      status: req.body?.status,
      actorId: account.id,
    })
    if (!result)
      return res.status(404).json({
        error: { code: 'not_found', message: 'Update not found.' },
      })
    await recordAudit({
      actorId: account.id,
      action:
        result.update.status === 'unpublished'
          ? 'gys.update_unpublished'
          : 'gys.update_published',
      targetType: 'gys_update',
      targetId: req.params.id,
      before: result.before,
      after: result.update,
      requestId: req.requestId,
    })
    res.json(result)
  } catch (error) {
    if (error.code === 'validation')
      return res.status(400).json({
        error: {
          code: error.code,
          message: error.message,
          fields: error.fields,
        },
      })
    throw error
  }
})
