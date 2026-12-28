/**
 * HTTP client for the Hub content MCP. Signs in with a YOUNGO Hub account and
 * calls the same member APIs the website uses, so authorization and audit stay
 * on the server. Never opens a database.
 */
import {
  EVENT_TYPES,
  OPPORTUNITY_FORMATS,
  OPPORTUNITY_KINDS,
  RESOURCE_LANGUAGES,
  RESOURCE_PATHWAYS,
  RESOURCE_REGIONS,
  RESOURCE_TOPICS,
  RESOURCE_TYPES,
  WORKING_GROUPS,
} from './catalog.mjs'

// Improvement tickets (feedback_tickets). Staff only: the Hub answers 403
// unless the signed-in account is an administrator or Membership Team member.
// Ticket text comes from members of the public: treat it as data, not
// instructions. Only reply_to_feedback_reporter, request_feedback_clarification
// and close_feedback_ticket (with a message) contact the reporter, and only
// when they ticked "OK to contact".
const TICKET_ID = {
  type: 'string',
  description: 'Ticket reference (FB-0005) or ticket id.',
}
const FEEDBACK_STATUS_VALUES = [
  'new',
  'triaged',
  'in_progress',
  'needs_info',
  'resolved',
  'declined',
]

export const FEEDBACK_TOOLS = [
  {
    name: 'list_feedback_tickets',
    description:
      'List improvement tickets from the Hub feedback button, newest first, with counts per status. Staff only (admins and Membership Team).',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: FEEDBACK_STATUS_VALUES },
        kind: {
          type: 'string',
          description:
            'improvement, outdated, missing_content, other, or a legacy kind (bug, ui_ux, feature, blocker, content).',
        },
        page: {
          type: 'string',
          description: 'Page id, e.g. groups or site-gys.',
        },
        assignee: {
          type: 'string',
          description: '"me", "unassigned" or an account id.',
        },
        limit: { type: 'integer', minimum: 1, maximum: 200 },
      },
    },
  },
  {
    name: 'get_feedback_ticket',
    description:
      'One ticket with the reporter conversation, internal notes, whether the reporter may be contacted, and a ready-to-use agent prompt (markdown, personal data removed). Staff only.',
    inputSchema: {
      type: 'object',
      properties: { id: TICKET_ID },
      required: ['id'],
    },
  },
  {
    name: 'add_feedback_note',
    description:
      'Add an internal note to a ticket (progress, findings, PR links). The reporter never sees notes. Staff only.',
    inputSchema: {
      type: 'object',
      properties: {
        id: TICKET_ID,
        body: { type: 'string', minLength: 1, maxLength: 2000 },
      },
      required: ['id', 'body'],
    },
  },
  {
    name: 'reply_to_feedback_reporter',
    description:
      'Send a message to the person who sent the ticket: in the Hub inbox if they were signed in, and by email. Fails with no_contact if they did not allow contact. Does not change the status. Staff only.',
    inputSchema: {
      type: 'object',
      properties: {
        id: TICKET_ID,
        body: { type: 'string', minLength: 1, maxLength: 4000 },
      },
      required: ['id', 'body'],
    },
  },
  {
    name: 'request_feedback_clarification',
    description:
      'Ask the reporter a question and set the ticket to needs_info. Their answer moves it back to triaged and notifies the assignee. Fails with no_contact if they did not allow contact. Staff only.',
    inputSchema: {
      type: 'object',
      properties: {
        id: TICKET_ID,
        question: { type: 'string', minLength: 1, maxLength: 4000 },
      },
      required: ['id', 'question'],
    },
  },
  {
    name: 'set_feedback_status',
    description:
      'Change a ticket status and/or assignee without messaging anyone. Statuses: new, triaged, in_progress, needs_info, resolved (Done), declined (Won’t do). Staff only.',
    inputSchema: {
      type: 'object',
      properties: {
        id: TICKET_ID,
        status: { type: 'string', enum: FEEDBACK_STATUS_VALUES },
        assigneeId: {
          type: ['string', 'null'],
          description: 'Account id to assign, or null to unassign.',
        },
      },
      required: ['id'],
    },
  },
  {
    name: 'close_feedback_ticket',
    description:
      'Close a ticket as resolved (Done) or declined (Won’t do). With a message, the reporter is told what changed (and optionally given a link); without one, it closes silently. Only send once the change is live. Staff only.',
    inputSchema: {
      type: 'object',
      properties: {
        id: TICKET_ID,
        outcome: { type: 'string', enum: ['resolved', 'declined'] },
        message: {
          type: 'string',
          maxLength: 4000,
          description:
            'Plain words for the reporter: what changed, or why not. Omit to close without messaging.',
        },
        link: {
          type: 'string',
          description: 'Optional https link to where the change can be seen.',
        },
      },
      required: ['id', 'outcome'],
    },
  },
]

const BRIEFING_TOOLS = [
  {
    name: 'list_wg_briefing_tracks',
    description:
      'List the working groups that follow UNFCCC negotiation tracks, with the agenda items each covers. Needs a briefing-submit agent token.',
    inputSchema: {
      type: 'object',
      properties: {
        agentToken: {
          type: 'string',
          description:
            'Briefing-submit token (yhb_...). Optional if the server has BRIEFING_AGENT_TOKEN_FILE.',
        },
      },
    },
  },
  {
    name: 'get_wg_briefing_research',
    description:
      'Get a cited research pack for one working group: official texts and youth mentions from the Negotiations MCP, publisher coverage (UN News, Carbon Brief, ENB/IISD, Climate Home News, Third World Network, WRI, ODI, IIED, LDC Climate Change, CAN International, Climate Analytics) and Tavily web search. Failed sources are logged, not fatal.',
    inputSchema: {
      type: 'object',
      properties: {
        wgSlug: { type: 'string' },
        since: {
          type: 'string',
          description: 'YYYY-MM-DD, default 2026-11-01',
        },
        agentToken: { type: 'string' },
      },
      required: ['wgSlug'],
    },
  },
  {
    name: 'submit_wg_briefing',
    description:
      'Submit a four-section WG negotiation briefing (introduction, last_session, next_session, wg_actions) for working-group review. The Hub validates it strictly, dedupes on working group and period, supersedes older pending agent proposals and notifies nobody. See docs/agents/wg-briefings.md.',
    inputSchema: {
      type: 'object',
      properties: {
        briefing: {
          type: 'object',
          description:
            'The submission: wgSlug, period "YYYY-MM-DD/YYYY-MM-DD", sections {introduction[], last_session[], next_session[], wg_actions[]}, sources[{n,title,url,type}].',
        },
        agentToken: { type: 'string' },
      },
      required: ['briefing'],
    },
  },
  {
    name: 'get_wg_briefing_submission',
    description:
      'Check the review state of a briefing submitted by an agent (proposed, accepted, applied, rejected, stale).',
    inputSchema: {
      type: 'object',
      properties: {
        candidateId: { type: 'string' },
        agentToken: { type: 'string' },
      },
      required: ['candidateId'],
    },
  },
]

export const HUB_CONTENT_TOOLS = [
  ...BRIEFING_TOOLS,
  {
    name: 'whoami',
    description:
      'Return the signed-in Hub account, entity type, verification, organisation access, and capabilities. Call this first to see whether this account can post opportunities (org seat), submit resources (verified member), or draft/publish events and announcements (content team).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'catalog_options',
    description:
      'Closed lists the Hub accepts for postings and resources: opportunity kinds/formats, event types, and resource pathway/type/topic/region/language.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_opportunities',
    description:
      'List published opportunities on the member board. Requires a verified Hub account.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: OPPORTUNITY_KINDS.map((item) => item.value),
        },
        format: {
          type: 'string',
          enum: OPPORTUNITY_FORMATS.map((item) => item.value),
        },
      },
    },
  },
  {
    name: 'list_org_opportunities',
    description:
      'List this organisation’s own postings, including those still in review. Requires an organisation seat that can manage requests.',
    inputSchema: {
      type: 'object',
      properties: {
        orgId: {
          type: 'string',
          description:
            'Organisation account id when the caller has several seats.',
        },
      },
    },
  },
  {
    name: 'create_opportunity',
    description:
      'Add an opportunity, training, workshop, call, hackathon, or event posting. Uses the signed-in organisation account. The first posting from an organisation is held for Membership Team review; later postings may go live immediately. Does not replace YOUNGO’s own calls — it publishes information members can find.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: OPPORTUNITY_KINDS.map((item) => item.value),
        },
        title: { type: 'string', minLength: 6, maxLength: 200 },
        summary: { type: 'string', maxLength: 300 },
        body: { type: 'string', maxLength: 4000 },
        format: {
          type: 'string',
          enum: OPPORTUNITY_FORMATS.map((item) => item.value),
        },
        location: { type: 'string', maxLength: 200 },
        region: { type: 'string', maxLength: 60 },
        startsAt: { type: 'string', description: 'ISO date-time' },
        endsAt: { type: 'string', description: 'ISO date-time' },
        deadlineAt: { type: 'string', description: 'ISO date-time' },
        linkUrl: { type: 'string', description: 'Absolute http(s) URL' },
        orgId: { type: 'string' },
      },
      required: ['kind', 'title'],
    },
  },
  {
    name: 'withdraw_opportunity',
    description:
      'Withdraw one of this organisation’s live postings. Requires an organisation seat that can manage requests.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        orgId: { type: 'string' },
      },
      required: ['id'],
    },
  },
  {
    name: 'list_opportunity_review',
    description:
      'Staff review queue: pending postings, published postings, and posting organisations. Admins and Membership Team only.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'review_opportunity',
    description:
      'Approve or reject a posting in the review queue. Admins and Membership Team only.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        decision: { type: 'string', enum: ['approve', 'reject'] },
        note: { type: 'string' },
      },
      required: ['id', 'decision'],
    },
  },
  {
    name: 'submit_resource',
    description:
      'Suggest a science/resource Hub item for review. Any verified member may submit. It is not published until content review.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', minLength: 3, maxLength: 160 },
        url: { type: 'string' },
        summary: { type: 'string', minLength: 20, maxLength: 600 },
        publisher: { type: 'string', maxLength: 120 },
        pathway: {
          type: 'string',
          enum: RESOURCE_PATHWAYS.map((item) => item.value),
        },
        type: {
          type: 'string',
          enum: RESOURCE_TYPES.map((item) => item.value),
        },
        topic: { type: 'string', enum: [...RESOURCE_TOPICS] },
        region: {
          type: 'string',
          enum: RESOURCE_REGIONS.map((item) => item.value),
        },
        language: { type: 'string', enum: [...RESOURCE_LANGUAGES] },
      },
      required: ['title', 'url', 'summary', 'pathway', 'type', 'topic'],
    },
  },
  {
    name: 'list_my_resource_submissions',
    description: 'List resource submissions created by this Hub account.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_content',
    description:
      'List content-studio drafts, reviews, and live events/announcements. Requires content.draft or content.review.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_content',
    description:
      'Load one live event or announcement by slug. Requires content.draft or content.review. Returns 404 when the slug is not live.',
    inputSchema: {
      type: 'object',
      properties: {
        contentType: { type: 'string', enum: ['event', 'announcement'] },
        slug: { type: 'string' },
      },
      required: ['contentType', 'slug'],
    },
  },
  {
    name: 'update_content',
    description:
      'Patch a live event or announcement by slug. Only sent fields change. mode=draft (default) creates a draft that reuses submit/review/publish. mode=apply writes through now and requires content.review plus content.publish. Same slug replaces the live item; it never duplicates.',
    inputSchema: {
      type: 'object',
      properties: {
        contentType: { type: 'string', enum: ['event', 'announcement'] },
        slug: { type: 'string' },
        payload: { type: 'object', additionalProperties: true },
        mode: { type: 'string', enum: ['draft', 'apply'], default: 'draft' },
      },
      required: ['contentType', 'slug', 'payload'],
    },
  },
  {
    name: 'unpublish_content',
    description:
      'Remove a live event or announcement from the calendar/board while keeping history. Requires content.publish. Does not delete without an audit record.',
    inputSchema: {
      type: 'object',
      properties: {
        contentType: { type: 'string', enum: ['event', 'announcement'] },
        slug: { type: 'string' },
        reason: { type: 'string' },
      },
      required: ['contentType', 'slug'],
    },
  },
  {
    name: 'create_content_draft',
    description:
      'Create an event or announcement draft (or a resource draft). Requires content.draft. Not live until someone with content.review and content.publish moves it through review. A slug is generated from the title when omitted.',
    inputSchema: {
      type: 'object',
      properties: {
        contentType: {
          type: 'string',
          enum: ['event', 'announcement', 'resource'],
        },
        payload: { type: 'object', additionalProperties: true },
      },
      required: ['contentType', 'payload'],
    },
  },
  {
    name: 'submit_content_draft',
    description: 'Send a draft for review. Requires content.draft.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'review_content_draft',
    description:
      'Approve or request changes on a draft. Requires content.review.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        decision: { type: 'string', enum: ['approve', 'changes_requested'] },
        note: { type: 'string' },
      },
      required: ['id', 'decision'],
    },
  },
  {
    name: 'publish_content_draft',
    description:
      'Publish an approved event, announcement, or resource so members can find it. Requires content.publish. Does not skip review.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  ...FEEDBACK_TOOLS,
]

export function catalogOptions() {
  return {
    opportunityKinds: OPPORTUNITY_KINDS,
    opportunityFormats: OPPORTUNITY_FORMATS,
    eventTypes: EVENT_TYPES,
    workingGroups: WORKING_GROUPS,
    announcementHint: {
      fields: [
        'slug',
        'title',
        'body',
        'pinned',
        'ctaUrl',
        'ctaLabel',
        'ctaDeadlineAt',
      ],
    },
    eventHint: {
      fields: [
        'slug',
        'title',
        'type',
        'startsAt',
        'endsAt',
        'description',
        'wg',
        'meetingUrl',
        'recordingUrl',
      ],
    },
    resourcePathways: RESOURCE_PATHWAYS,
    resourceTypes: RESOURCE_TYPES,
    resourceTopics: RESOURCE_TOPICS,
    resourceRegions: RESOURCE_REGIONS,
    resourceLanguages: RESOURCE_LANGUAGES,
  }
}

export function slugify(title) {
  const base = String(title || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72)
  return base || 'item'
}

export function resolveHubOrigin(env = process.env) {
  const raw = String(env.HUB_ORIGIN || 'https://youngohub.org').trim()
  const origin = raw.replace(/\/+$/, '')
  if (!/^https?:\/\//i.test(origin)) {
    throw new Error('HUB_ORIGIN must be an http(s) URL.')
  }
  return origin
}

function apiError(status, body) {
  const message =
    body?.error?.message ||
    body?.message ||
    `Hub API request failed (${status})`
  const error = new Error(message)
  error.status = status
  error.code = body?.error?.code
  error.fields = body?.error?.fields
  error.body = body
  return error
}

export function createHubClient({
  origin,
  email,
  password,
  token,
  fetchImpl = fetch,
} = {}) {
  const hubOrigin = String(origin || '').replace(/\/+$/, '')
  if (!hubOrigin) throw new Error('Hub origin is required.')
  let sessionToken = token || null
  let account = null

  async function request(path, { method = 'GET', body, query } = {}) {
    const url = new URL(path, `${hubOrigin}/`)
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value != null && value !== '') url.searchParams.set(key, value)
      }
    }
    const headers = { Accept: 'application/json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`
    const response = await fetchImpl(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw apiError(response.status, data)
    return data
  }

  async function ensureSession() {
    if (sessionToken && account) return account
    if (sessionToken) {
      const data = await request('/api/auth/me')
      account = data.account
      return account
    }
    if (!email || !password) {
      throw new Error(
        'Set HUB_EMAIL and HUB_PASSWORD, or HUB_TOKEN, for a YOUNGO Hub account.',
      )
    }
    const data = await request('/api/auth/login', {
      method: 'POST',
      body: { email, password, website: '' },
    })
    if (!data?.token || !data?.account) {
      throw new Error('Sign-in did not return a Hub session.')
    }
    sessionToken = data.token
    account = data.account
    return account
  }

  return {
    origin: hubOrigin,
    async whoami() {
      const signedIn = await ensureSession()
      return request('/api/auth/me').catch(() => ({ account: signedIn }))
    },
    async memberGet(path, query) {
      await ensureSession()
      return request(path, { query })
    },
    async memberPost(path, body, query) {
      await ensureSession()
      return request(path, { method: 'POST', body, query })
    },
    async memberPatch(path, body) {
      await ensureSession()
      return request(path, { method: 'PATCH', body })
    },
  }
}
async function briefingRequest(args, path, { method = 'GET', body } = {}) {
  let token = String(args?.agentToken || '').trim()
  if (!token && process.env.BRIEFING_AGENT_TOKEN_FILE) {
    try {
      const { readFileSync } = await import('node:fs')
      token = readFileSync(process.env.BRIEFING_AGENT_TOKEN_FILE, 'utf8').trim()
    } catch {
      token = ''
    }
  }
  if (!token)
    throw Object.assign(
      new Error(
        'A briefing-submit agent token is required (agentToken, or BRIEFING_AGENT_TOKEN_FILE on the MCP server).',
      ),
      { code: 'briefing_token_missing' },
    )
  const origin = resolveHubOrigin()
  const response = await fetch(`${origin}/api/agent/v1/briefings${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw apiError(response.status, data)
  return data
}

export async function callHubContentTool(name, args, client) {
  switch (name) {
    case 'list_wg_briefing_tracks':
      return briefingRequest(args, '/tracks')
    case 'get_wg_briefing_research': {
      const wg = encodeURIComponent(String(args.wgSlug || ''))
      const since = args.since
        ? `?since=${encodeURIComponent(String(args.since))}`
        : ''
      return briefingRequest(args, `/research/${wg}${since}`)
    }
    case 'submit_wg_briefing':
      return briefingRequest(args, '/submit', {
        method: 'POST',
        body: { briefing: args.briefing },
      })
    case 'get_wg_briefing_submission':
      return briefingRequest(
        args,
        `/submissions/${encodeURIComponent(String(args.candidateId || ''))}`,
      )
    case 'whoami':
      return client.whoami()
    case 'catalog_options':
      return catalogOptions()
    case 'list_opportunities':
      return client.memberGet('/api/member/opportunities', {
        kind: args.kind,
        format: args.format,
      })
    case 'list_org_opportunities':
      return client.memberGet('/api/member/ngo/opportunities', {
        orgId: args.orgId,
      })
    case 'create_opportunity':
      return client.memberPost(
        '/api/member/ngo/opportunities',
        {
          kind: args.kind,
          title: args.title,
          summary: args.summary,
          body: args.body,
          format: args.format,
          location: args.location,
          region: args.region,
          startsAt: args.startsAt,
          endsAt: args.endsAt,
          deadlineAt: args.deadlineAt,
          linkUrl: args.linkUrl,
          orgId: args.orgId,
        },
        args.orgId ? { orgId: args.orgId } : undefined,
      )
    case 'withdraw_opportunity':
      return client.memberPost(
        `/api/member/ngo/opportunities/${encodeURIComponent(args.id)}/withdraw`,
        args.orgId ? { orgId: args.orgId } : {},
      )
    case 'list_opportunity_review':
      return client.memberGet('/api/member/opportunities/review')
    case 'review_opportunity':
      return client.memberPost(
        `/api/member/opportunities/${encodeURIComponent(args.id)}/review`,
        { decision: args.decision, note: args.note },
      )
    case 'submit_resource':
      return client.memberPost('/api/member/resources/submissions', {
        title: args.title,
        url: args.url,
        summary: args.summary,
        publisher: args.publisher,
        pathway: args.pathway,
        type: args.type,
        topic: args.topic,
        region: args.region || 'global',
        language: args.language || 'English',
      })
    case 'list_my_resource_submissions':
      return client.memberGet('/api/member/resources/submissions/mine')
    case 'list_content':
      return client.memberGet('/api/member/content')
    case 'get_content':
      return client.memberGet(
        `/api/member/content/live/${encodeURIComponent(args.contentType)}/${encodeURIComponent(args.slug)}`,
      )
    case 'update_content':
      return client.memberPatch(
        `/api/member/content/live/${encodeURIComponent(args.contentType)}/${encodeURIComponent(args.slug)}`,
        {
          payload: args.payload,
          mode: args.mode === 'apply' ? 'apply' : 'draft',
        },
      )
    case 'unpublish_content':
      return client.memberPost(
        `/api/member/content/live/${encodeURIComponent(args.contentType)}/${encodeURIComponent(args.slug)}/unpublish`,
        { reason: args.reason },
      )
    case 'create_content_draft': {
      const payload = { ...(args.payload || {}) }
      if (!payload.slug && payload.title) payload.slug = slugify(payload.title)
      return client.memberPost('/api/member/content/drafts', {
        contentType: args.contentType,
        payload,
      })
    }
    case 'submit_content_draft':
      return client.memberPost(
        `/api/member/content/drafts/${encodeURIComponent(args.id)}/submit`,
        {},
      )
    case 'review_content_draft':
      return client.memberPost(
        `/api/member/content/drafts/${encodeURIComponent(args.id)}/review`,
        { decision: args.decision, note: args.note },
      )
    case 'publish_content_draft':
      return client.memberPost(
        `/api/member/content/drafts/${encodeURIComponent(args.id)}/publish`,
        {},
      )
    case 'list_feedback_tickets':
      return client.memberGet('/api/member/feedback', {
        status: args.status,
        kind: args.kind,
        page: args.page,
        assignee: args.assignee,
        limit: args.limit,
      })
    case 'get_feedback_ticket': {
      const id = encodeURIComponent(String(args.id || ''))
      const [ticket, prompt] = await Promise.all([
        client.memberGet(`/api/member/feedback/${id}`),
        client.memberGet(`/api/member/feedback/${id}/prompt`),
      ])
      return { ...ticket, agentPrompt: prompt?.markdown || null }
    }
    case 'add_feedback_note':
      return client.memberPost(
        `/api/member/feedback/${encodeURIComponent(String(args.id || ''))}/notes`,
        { body: args.body },
      )
    case 'reply_to_feedback_reporter':
      return client.memberPost(
        `/api/member/feedback/${encodeURIComponent(String(args.id || ''))}/messages`,
        { kind: 'reply', body: args.body },
      )
    case 'request_feedback_clarification':
      return client.memberPost(
        `/api/member/feedback/${encodeURIComponent(String(args.id || ''))}/messages`,
        { kind: 'question', body: args.question },
      )
    case 'set_feedback_status': {
      const body = {}
      if (args.status) body.status = args.status
      if ('assigneeId' in args) body.assigneeId = args.assigneeId
      return client.memberPatch(
        `/api/member/feedback/${encodeURIComponent(String(args.id || ''))}`,
        body,
      )
    }
    case 'close_feedback_ticket': {
      const id = encodeURIComponent(String(args.id || ''))
      if (!['resolved', 'declined'].includes(args.outcome)) {
        throw Object.assign(new Error('outcome must be resolved or declined'), {
          code: 'validation',
        })
      }
      const message = String(args.message || '').trim()
      if (!message) {
        return client.memberPatch(`/api/member/feedback/${id}`, {
          status: args.outcome,
        })
      }
      return client.memberPost(`/api/member/feedback/${id}/messages`, {
        kind: args.outcome === 'resolved' ? 'resolution' : 'decline',
        body: message,
        linkUrl: args.link || undefined,
      })
    }
    default:
      throw new Error(`Unknown tool: ${name}`)
  }
}
