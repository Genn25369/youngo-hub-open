// Authenticated member API. Routes are grouped by the audience they serve —
// each module owns its own guards and mounts at the same base path, so the
// public surface is unchanged from when this lived in a single file.
import { Router } from 'express'
import { router as core } from './core.js'
import { router as people } from './people.js'
import { router as wg } from './wg.js'
import { router as wgContact } from './wgContact.js'
import { router as wgContactAdmin } from './wgContactAdmin.js'
import { router as ngo } from './ngo.js'
import { router as teams } from './teams.js'
import { router as content } from './content.js'
import { router as feedback } from './feedback.js'
import { router as opportunities } from './opportunities.js'
import { router as admin } from './admin.js'
import { router as cpCalls } from './cpCalls.js'
import { router as cpSessions } from './cpSessions.js'
import { router as publicActions } from './publicActions.js'
import { router as resources } from './resources.js'
import { router as notifications } from './notifications.js'
import { router as agentKeys } from './agentKeys.js'
import { router as mailDrafts } from './mailDrafts.js'
import { router as collective } from './collective.js'
import { router as coy } from './coy.js'
import { router as representation } from './representation.js'
import { router as mandateJoin } from './mandateJoin.js'
import { router as stocktake2026 } from './stocktake2026.js'
import { router as youngo2027 } from './youngo2027.js'
import { router as taskforces } from './taskforces.js'
import { router as policies } from './policies.js'
import { router as actionPoints } from './actionPoints.js'
import { router as usage } from './usage.js'

export const memberRouter = Router()

// Nothing behind /api/member is cacheable: every response is account-specific.
memberRouter.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

// Mount order matches the original file so route precedence cannot shift.
memberRouter.use(core)
memberRouter.use(people)
memberRouter.use(wg)
memberRouter.use(wgContact)
memberRouter.use(wgContactAdmin)
memberRouter.use(ngo)
memberRouter.use('/staff/points', (_req, res) =>
  res.status(410).json({
    error: {
      code: 'retired',
      message: 'Contribution points have been retired. Use work and follow-up.',
    },
  }),
)
memberRouter.use(teams)
memberRouter.use(content)
memberRouter.use(resources)
memberRouter.use(notifications)
memberRouter.use(feedback)
memberRouter.use(opportunities)
memberRouter.use(cpCalls)
memberRouter.use(cpSessions)
memberRouter.use(publicActions)
memberRouter.use(admin)
memberRouter.use(agentKeys)
memberRouter.use(mailDrafts)
memberRouter.use(collective)
memberRouter.use(coy)
memberRouter.use(representation)
memberRouter.use(mandateJoin)
memberRouter.use(stocktake2026)
memberRouter.use(youngo2027)
memberRouter.use(taskforces)
memberRouter.use(policies)
memberRouter.use(actionPoints)
memberRouter.use(usage)
