import { taskforcesForCards } from '../lib/taskforces.js'
import { Router } from 'express'
import * as store from '../lib/store.js'
import { getPublicGys } from '../lib/gysPublic.js'
import { getSessionAccount } from '../lib/accounts.js'
import { getWgProgress, wgWorkspaceOpen } from '../lib/lifecycle.js'
import { listGroupsWithActivity } from '../lib/groupActivity.js'
import {
  eventView,
  groupView,
  feedView,
  searchView,
  directoryView,
} from '../lib/publicViews.js'
import { createRateLimiter } from '../lib/rateLimit.js'
import {
  createTicket,
  normalizeSectionFeedback,
  submitterTicket,
  listMessages,
  reporterView,
  ticketForReporterToken,
} from '../lib/feedback.js'
import { afterTicketCreated, reporterReply } from './member/feedback.js'
import { bearerToken } from '../lib/security.js'
import { listResourceCatalogue } from '../lib/resourceCatalogue.js'
import { listThisWeek } from '../lib/publicActions.js'
import { THIS_WEEK_HORIZON_DAYS } from '../../shared/publicActions.js'
import { getPool } from '../lib/db.js'
import { getPublicPage } from '../lib/publicPages.js'
import { getPublicConsultation } from '../lib/youngo2027.js'
import {
  publicCouncil,
  publicCouncilDecision,
} from '../modules/platform/service.ts'
import {
  previewRoleInvite,
  publicPortal,
  publicRound,
} from '../lib/representation.js'

export const publicRouter = Router()

// Signed-out visitors see only submissions that are open for input, and never
// working-draft links or internal workflow states (drafting, internal review).
const PUBLIC_SUBMISSION_STATES = new Set(['open', 'submitted', 'archived'])
function publicSubmission(item) {
  return {
    slug: item.slug,
    title: item.title,
    status: item.status,
    deadlineAt: item.deadlineAt,
    unfcccUrl: item.unfcccUrl || null,
    finalUrl: item.finalUrl || null,
    wg: item.wg || null,
  }
}
const gysSignupLimit = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 6 })

// Signed-out suggestions are limited three ways: per network address, per email,
// and for the whole site per day, so no single source can flood the queue.
const feedbackIpLimit = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 5 })
const feedbackEmailLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 3,
  key: (req) =>
    `email:${String(req.body?.email || '')
      .trim()
      .toLowerCase()
      .slice(0, 200)}`,
})
const feedbackDailyLimit = createRateLimiter({
  windowMs: 24 * 60 * 60 * 1000,
  max: 100,
  key: () => 'site',
})
// A real person needs a few seconds to write ten characters; a script does not.
const MIN_FEEDBACK_FILL_MS = 2500

publicRouter.use(async (req, res, next) => {
  try {
    const account = await getSessionAccount(bearerToken(req))
    if (account?.isVerified) {
      req.publicAccount = account
      res.set('Cache-Control', 'no-store')
    }
    next()
  } catch (err) {
    next(err)
  }
})

const viewOptions = (req) => ({ includePrivate: Boolean(req.publicAccount) })

publicRouter.get('/youngo-2027', async (_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  try {
    res.json(await getPublicConsultation())
  } catch (error) {
    if ([404, 503].includes(error.status)) {
      return res.status(error.status).json({
        error: {
          code: error.code,
          message: 'Consultation status is unavailable.',
        },
      })
    }
    next(error)
  }
})

publicRouter.get('/representation', async (_req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json(await publicPortal())
})

publicRouter.get('/representation/:slug', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const round = await publicRound(req.params.slug)
  if (!round) {
    return res.status(404).json({
      error: { code: 'not_found', message: 'That selection is not published.' },
    })
  }
  res.json(round)
})

publicRouter.get('/role-invites/:token', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const invite = await previewRoleInvite(req.params.token)
  if (!invite) {
    return res.status(404).json({
      error: {
        code: 'not_found',
        message: 'This invite is no longer available.',
      },
    })
  }
  res.json(invite)
})

publicRouter.get('/pages/:slug', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const page = await getPublicPage(req.params.slug)
  if (!page)
    return res
      .status(404)
      .json({ error: { code: 'not_found', message: 'Unknown public page.' } })
  res.json(page)
})

publicRouter.get('/recognition', (_req, res) => {
  res.status(410).json({
    error: {
      code: 'retired',
      message: 'Contribution points have been retired.',
    },
  })
})

// Taskforces shown on cards, with public join counts only (never names).
publicRouter.get('/taskforces/cards', async (req, res) => {
  res.json({ cards: await taskforcesForCards(null) })
})

publicRouter.get('/feed', (req, res) => {
  res.json(feedView(store.getFeed(), viewOptions(req)))
})

publicRouter.get('/events', (req, res) => {
  res.json({
    items: store
      .listCalendarEntries({ type: req.query.type })
      .map((event) => eventView(event, viewOptions(req))),
  })
})

publicRouter.get('/events/:slug', (req, res) => {
  const event = store.getCalendarEntry(req.params.slug)
  if (!event)
    return res
      .status(404)
      .json({ error: { code: 'not_found', message: 'Unknown event' } })
  res.json(eventView(event, viewOptions(req)))
})

publicRouter.get('/submissions', (req, res) => {
  const items = store.listSubmissions(req.query.state || 'open')
  res.json({
    items: req.publicAccount
      ? items
      : items
          .filter((item) =>
            req.query.state === 'archive'
              ? PUBLIC_SUBMISSION_STATES.has(item.status)
              : item.status === 'open',
          )
          .map(publicSubmission),
    filings: store.listFilings(),
  })
})

// "This week": at most three open, public contact-point actions reviewed in
// the Hub, merged with curated UNFCCC filings (counted as reviewed), all
// due in the next seven days, soonest first. Filtering happens in SQL and again in
// selectThisWeek; drafts and member-only records never reach this response.
publicRouter.get('/this-week', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store')
    const { items, pilot } = await listThisWeek()
    res.json({
      items,
      pilotWorkingGroup: pilot,
      horizonDays: THIS_WEEK_HORIZON_DAYS,
      generatedAt: new Date().toISOString(),
    })
  } catch (error) {
    next(error)
  }
})

publicRouter.get('/submissions/:slug', (req, res) => {
  const found = store.getSubmission(req.params.slug)
  const submission = req.publicAccount
    ? found
    : found && PUBLIC_SUBMISSION_STATES.has(found.status)
      ? publicSubmission(found)
      : null
  if (!submission)
    return res
      .status(404)
      .json({ error: { code: 'not_found', message: 'Unknown submission' } })
  res.json(submission)
})

publicRouter.get('/council', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const state = req.query.state || 'active'
  res.json({
    items: getPool() ? await publicCouncil(state) : store.listCouncil(state),
  })
})

publicRouter.get('/council/:slug', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const decision = getPool()
    ? await publicCouncilDecision(req.params.slug)
    : store.getDecision(req.params.slug)
  if (!decision)
    return res
      .status(404)
      .json({ error: { code: 'not_found', message: 'Unknown decision' } })
  res.json(decision)
})

publicRouter.get('/coys', (req, res) => {
  res.json({
    items: store.listCoys({ type: req.query.type, region: req.query.region }),
  })
})

publicRouter.get('/coys/:slug', (req, res) => {
  const coy = store.getCoy(req.params.slug)
  if (!coy)
    return res
      .status(404)
      .json({ error: { code: 'not_found', message: 'Unknown COY' } })
  res.json(coy)
})

publicRouter.get('/groups', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store')
    const groups = await listGroupsWithActivity({
      includePrivate: Boolean(req.publicAccount),
    })
    res.json({
      items: groups.map((group) => groupView(group, viewOptions(req))),
    })
  } catch (err) {
    next(err)
  }
})

publicRouter.get('/groups/:slug', async (req, res, next) => {
  try {
    const group = store.getGroup(req.params.slug)
    if (!group)
      return res.status(404).json({
        error: { code: 'not_found', message: 'Unknown working group' },
      })

    const progress = req.publicAccount
      ? await getWgProgress(req.publicAccount.id, req.params.slug)
      : null
    const includeWorkspace = wgWorkspaceOpen(progress)

    res.json({
      ...groupView(group, {
        ...viewOptions(req),
        includeWorkspace,
      }),
      // The page cannot infer this from which links it was sent.
      introductionComplete: includeWorkspace,
      membershipDeclined: progress?.status === 'rejected',
    })
  } catch (err) {
    next(err)
  }
})

publicRouter.get('/directory', (req, res) => {
  const includePrivate = Boolean(req.publicAccount)
  res.json({
    items: directoryView(store.listDirectory({ member: includePrivate }), {
      includePrivate,
    }),
  })
})

publicRouter.get('/gys', async (req, res, next) => {
  try {
    const gys = await getPublicGys()
    if (!gys)
      return res.status(404).json({
        error: { code: 'not_found', message: 'No statement available' },
      })
    res.json(gys)
  } catch (error) {
    next(error)
  }
})

/** Public catalogue with explicit verification state. Drafts never cross this API. */
publicRouter.get('/resources', async (req, res, next) => {
  try {
    const items = await listResourceCatalogue()
    res.json({ items })
  } catch (error) {
    next(error)
  }
})

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

// Public GYS signup. A honeypot and field limits reduce automated spam without
// adding a CAPTCHA. Logs may include country and organisation, but not names or
// email addresses.
publicRouter.post('/gys/signup', gysSignupLimit, async (req, res) => {
  const b = req.body || {}
  if (b.website) return res.status(201).json({ ok: true }) // honeypot: bots fill this; feign success

  const name = String(b.name || '').trim()
  const email = String(b.email || '').trim()
  const country = String(b.country || '').trim()
  const organization = String(b.organization || '').trim()

  const fields = {}
  if (!name) fields.name = 'Please enter your name.'
  if (!EMAIL_RE.test(email)) fields.email = 'Please enter a valid email.'
  if (!country) fields.country = 'Please enter your country.'
  if (
    name.length > 120 ||
    email.length > 160 ||
    country.length > 80 ||
    organization.length > 160
  ) {
    return res.status(400).json({
      error: { code: 'too_long', message: 'One of the fields is too long.' },
    })
  }
  if (Object.keys(fields).length) {
    return res.status(400).json({
      error: {
        code: 'validation',
        message: 'Please check the form.',
        fields,
      },
    })
  }

  try {
    const record = await store.addGysSignup({
      name,
      email,
      country,
      organization: organization || null,
      cycle: 'GYS2026',
    })
    console.log(
      JSON.stringify({
        event: 'gys_signup',
        cycle: 'GYS2026',
        country: record.country,
        organization: record.organization,
        at: record.at,
      }),
    )
    res.status(201).json({ ok: true })
  } catch (err) {
    console.error('gys_signup failed:', err.message)
    res.status(500).json({
      error: {
        code: 'server_error',
        message: 'We could not save your signup. Please try again.',
      },
    })
  }
})

publicRouter.get('/search', (req, res) => {
  res.json(
    searchView(store.search(String(req.query.q || '')), viewOptions(req)),
  )
})

/**
 * Suggestions from the public site. A signed-in member is attached to their
 * account; a signed-out visitor must leave an email. Spam controls: rate limits
 * by address, email and day; a hidden field real people never fill; a minimum
 * fill time. Bots that trip the hidden field or timer get a normal-looking reply
 * and nothing is stored.
 */
publicRouter.post(
  '/feedback',
  feedbackIpLimit,
  feedbackEmailLimit,
  feedbackDailyLimit,
  async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store')
      const account = req.publicAccount || null
      let input
      try {
        input = normalizeSectionFeedback(req.body, {
          publicVisitor: !account,
        })
      } catch (error) {
        return res
          .status(400)
          .json({ error: { code: 'validation', message: error.message } })
      }
      const body = req.body || {}
      const elapsed = Number(body.elapsedMs)
      if (
        String(body.website || '').trim() ||
        !Number.isFinite(elapsed) ||
        elapsed < MIN_FEEDBACK_FILL_MS
      ) {
        return res.status(201).json({ item: { ref: null, discarded: true } })
      }
      const ticket = await createTicket(input, account?.id || null)
      await afterTicketCreated(ticket, account, req.requestId)
      res.status(201).json({ item: submitterTicket(ticket) })
    } catch (error) {
      next(error)
    }
  },
)

// Signed-out reporters read and answer their ticket through the link in the
// team's email. The link is the only credential; it shows the reporter's own
// text and the team's messages, never internal notes or staff names.
const reporterLinkLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 60,
})
const reporterReplyLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
})

function linkNotFound(res) {
  return res.status(404).json({
    error: {
      code: 'not_found',
      message: 'This feedback link is not valid any more.',
    },
  })
}

publicRouter.get(
  '/feedback/t/:token',
  reporterLinkLimit,
  async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store')
      res.set('Referrer-Policy', 'no-referrer')
      const ticket = await ticketForReporterToken(req.params.token)
      if (!ticket) return linkNotFound(res)
      res.json({ item: reporterView(ticket, await listMessages(ticket.id)) })
    } catch (error) {
      next(error)
    }
  },
)

publicRouter.post(
  '/feedback/t/:token/messages',
  reporterReplyLimit,
  async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store')
      const ticket = await ticketForReporterToken(req.params.token)
      if (!ticket) return linkNotFound(res)
      const result = await reporterReply(ticket, req.body?.body, {
        actorId: null,
        requestId: req.requestId,
      })
      if (result.error)
        return res.status(result.status).json({ error: result.error })
      res.status(201).json({ item: result.item })
    } catch (error) {
      next(error)
    }
  },
)
