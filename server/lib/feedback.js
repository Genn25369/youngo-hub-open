// Feedback tickets raised by members from anywhere in the Hub.
// PostgreSQL when configured, a local JSON file in fixture mode.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { getPool } from './db.js'
import { readJson, writeJson } from './jsonFile.js'
import {
  MAX_FEEDBACK_TEXT,
  MAX_FEEDBACK_LINKS,
  MAX_PUBLIC_FEEDBACK_LINKS,
  MIN_FEEDBACK_TEXT,
  SECTION_FEEDBACK_TYPES,
  SECTION_FEEDBACK_TYPE_VALUES,
  CLOSED_TICKET_STATUSES,
  MAX_MESSAGE_TEXT,
  MESSAGE_STATUS_EFFECT,
  STAFF_MESSAGE_KINDS,
  classifyFeedbackLink,
  normalizeFeedbackLinks,
  parseTicketRef,
  ticketRef,
} from '../../shared/sectionFeedback.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const ticketsPath = path.join(here, '../../data/feedback-tickets.json')

export const FEEDBACK_KINDS = [
  { value: 'bug', label: 'Something is broken' },
  { value: 'ui_ux', label: 'Design or usability' },
  { value: 'feature', label: 'Feature idea' },
  { value: 'blocker', label: 'I am blocked' },
  { value: 'content', label: 'Wrong or missing content' },
  { value: 'other', label: 'Something else' },
]

export const FEEDBACK_SEVERITIES = [
  { value: 'low', label: 'Minor' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'Serious' },
  { value: 'critical', label: 'Cannot use the Hub' },
]

export const FEEDBACK_STATUSES = [
  'new',
  'triaged',
  'in_progress',
  'needs_info',
  'resolved',
  'declined',
]

export { SECTION_FEEDBACK_TYPES }

const KIND_VALUES = new Set([
  ...FEEDBACK_KINDS.map((k) => k.value),
  ...SECTION_FEEDBACK_TYPE_VALUES,
])
const SEVERITY_VALUES = new Set(FEEDBACK_SEVERITIES.map((s) => s.value))

function trimmed(value, max) {
  return String(value ?? '')
    .trim()
    .slice(0, max)
}

/**
 * Normalise and validate a submitted ticket. Throws with `.code = 'validation'`
 * so the route can map it to a 400 without inspecting the message.
 */
export function normalizeTicketInput(input = {}) {
  const title = trimmed(input.title, 200)
  if (title.length < 6) {
    throw Object.assign(
      new Error('Give the report a title of at least 6 characters.'),
      { code: 'validation' },
    )
  }
  const kind = String(input.kind || 'other')
  if (!KIND_VALUES.has(kind)) {
    throw Object.assign(new Error('Choose a valid feedback type.'), {
      code: 'validation',
    })
  }
  const severity = String(input.severity || 'normal')
  if (!SEVERITY_VALUES.has(severity)) {
    throw Object.assign(new Error('Choose a valid severity.'), {
      code: 'validation',
    })
  }
  return {
    kind,
    severity,
    title,
    body: trimmed(input.body, 4000) || null,
    // Only same-origin paths are stored, so a crafted payload cannot turn the
    // triage queue into a link to somewhere else. The second character must not
    // be a slash: "//host" is protocol-relative and would leave the origin.
    pagePath: /^\/(?!\/)[\w\-/.?=&%]*$/.test(String(input.pagePath || ''))
      ? trimmed(input.pagePath, 300)
      : null,
    userAgent: trimmed(input.userAgent, 300) || null,
    viewport: /^\d{1,5}x\d{1,5}$/.test(String(input.viewport || ''))
      ? String(input.viewport)
      : null,
  }
}

function publicTicket(row) {
  if (!row) return null
  const number =
    row.ticket_number == null ? null : Number(row.ticket_number) || null
  return {
    id: row.id,
    ticketNumber: number,
    ref: ticketRef(number),
    kind: row.kind,
    severity: row.severity,
    title: row.title,
    body: row.body,
    pagePath: row.page_path,
    pageId: row.page_id || null,
    pageTitle: row.page_title || null,
    sectionId: row.section_id || null,
    sectionTitle: row.section_title || null,
    links: Array.isArray(row.links) ? row.links : [],
    contactConsent: Boolean(row.contact_consent),
    source: row.source || 'member',
    userAgent: row.user_agent,
    viewport: row.viewport,
    status: row.status,
    triageNote: row.triage_note,
    githubIssueUrl: row.github_issue_url,
    reporterAccountId: row.reporter_account_id,
    reporterName: row.reporter_name || row.submitter_name || null,
    reporterEmail: row.reporter_email || row.submitter_email || null,
    assigneeAccountId: row.assignee_account_id || null,
    assigneeName: row.assignee_name || null,
    noteCount: Number(row.note_count) || 0,
    messageCount: Number(row.message_count) || 0,
    reporterTokenVersion: Number(row.reporter_token_version) || 1,
    lastReporterMessageAt: row.last_reporter_message_at || null,
    lastStaffMessageAt: row.last_staff_message_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/** What a submitter may see about their own ticket: no staff notes or assignee. */
export function submitterTicket(ticket) {
  if (!ticket) return null
  return {
    id: ticket.id,
    body: ticket.body,
    ticketNumber: ticket.ticketNumber,
    ref: ticket.ref,
    kind: ticket.kind,
    title: ticket.title,
    pagePath: ticket.pagePath,
    pageTitle: ticket.pageTitle,
    sectionTitle: ticket.sectionTitle,
    links: ticket.links,
    status: ticket.status,
    createdAt: ticket.createdAt,
  }
}

const SECTION_ID = /^[a-z0-9][a-z0-9:_./-]{0,79}$/

function validation(message) {
  return Object.assign(new Error(message), { code: 'validation' })
}

function cleanLabel(value, max) {
  return trimmed(value, max).replace(/\s+/g, ' ')
}

/**
 * Validate feedback sent from the section button. Page, route and section are
 * filled in by the client from where the person was standing, but nothing the
 * client says is trusted: routes must be same-origin paths and links must be
 * public http(s) addresses. `publicVisitor` tightens the rules for signed-out
 * submissions: an email is required and fewer links are accepted.
 */
export function normalizeSectionFeedback(
  input = {},
  { publicVisitor = false } = {},
) {
  const type = String(input.type || 'improvement')
  if (!SECTION_FEEDBACK_TYPE_VALUES.includes(type)) {
    throw validation('Choose what kind of feedback this is.')
  }
  const text = trimmed(input.text, MAX_FEEDBACK_TEXT)
  if (text.length < MIN_FEEDBACK_TEXT) {
    throw validation(
      `Tell us what to improve in at least ${MIN_FEEDBACK_TEXT} characters.`,
    )
  }
  const route = String(input.route || '')
  if (!/^\/(?!\/)[\w\-/.%]*$/.test(route) || route.length > 300) {
    throw validation('The page this feedback is about could not be read.')
  }
  const pageId = trimmed(input.pageId, 80)
  if (!SECTION_ID.test(pageId)) {
    throw validation('The page this feedback is about could not be read.')
  }
  const pageTitle = cleanLabel(input.pageTitle, 120)
  if (!pageTitle) {
    throw validation('The page this feedback is about could not be read.')
  }
  let sectionId = trimmed(input.sectionId, 80) || null
  if (sectionId && !SECTION_ID.test(sectionId)) sectionId = null
  const sectionTitle = sectionId ? cleanLabel(input.sectionTitle, 120) : ''
  if (sectionId && !sectionTitle) sectionId = null

  const { links, errors } = normalizeFeedbackLinks(input.links, {
    max: publicVisitor ? MAX_PUBLIC_FEEDBACK_LINKS : MAX_FEEDBACK_LINKS,
  })
  if (errors.length) throw validation(errors[0].message)

  let email = null
  if (publicVisitor) {
    email = trimmed(input.email, 200).toLowerCase()
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(email)) {
      throw validation('Enter an email address so the team can reply.')
    }
  }
  const label = sectionId ? sectionTitle : pageTitle
  const firstLine = text.split(/\n/)[0].slice(0, 90)
  return {
    kind: type,
    severity: 'normal',
    title: `${label}: ${firstLine}`.slice(0, 200),
    body: text,
    pagePath: route,
    pageId,
    pageTitle,
    sectionId,
    sectionTitle: sectionId ? sectionTitle : null,
    links,
    contactConsent: input.contactConsent === true,
    submitterName: publicVisitor ? cleanLabel(input.name, 120) || null : null,
    submitterEmail: email,
    source: publicVisitor ? 'public' : 'member',
    userAgent: trimmed(input.userAgent, 300) || null,
    viewport: /^\d{1,5}x\d{1,5}$/.test(String(input.viewport || ''))
      ? String(input.viewport)
      : null,
  }
}

/** True when a request body comes from the section form rather than the old report form. */
export function isSectionFeedback(input = {}) {
  return Boolean(input.pageId || input.sectionId || input.text)
}

const JOIN_SQL = `SELECT t.*, a.name AS reporter_name, a.email AS reporter_email,
         s.name AS assignee_name,
         (SELECT count(*) FROM feedback_ticket_notes n WHERE n.ticket_id = t.id) AS note_count,
         (SELECT count(*) FROM feedback_ticket_messages m WHERE m.ticket_id = t.id) AS message_count
    FROM feedback_tickets t
    LEFT JOIN hub_accounts a ON a.id = t.reporter_account_id
    LEFT JOIN hub_accounts s ON s.id = t.assignee_account_id`

function fixtureAccounts() {
  return readJson(path.join(here, '../../data/hub-accounts.json'), [])
}

function fixtureRow(row) {
  const accounts = fixtureAccounts()
  const reporter = accounts.find((a) => a.id === row.reporter_account_id)
  const assignee = accounts.find((a) => a.id === row.assignee_account_id)
  return {
    ...row,
    reporter_name: reporter?.name || null,
    reporter_email: reporter?.email || null,
    assignee_name: assignee?.name || null,
    note_count: (row.notes || []).length,
    message_count: (row.messages || []).length,
  }
}

export async function createTicket(ticket, reporterAccountId) {
  const pool = getPool()
  const values = {
    links: ticket.links || [],
    contactConsent: Boolean(ticket.contactConsent),
    source: ticket.source || 'member',
  }
  if (pool) {
    const { rows } = await pool.query(
      `INSERT INTO feedback_tickets
         (reporter_account_id, kind, severity, title, body, page_path, user_agent, viewport,
          page_id, page_title, section_id, section_title, links, contact_consent, source,
          submitter_name, submitter_email)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17) RETURNING *`,
      [
        reporterAccountId,
        ticket.kind,
        ticket.severity,
        ticket.title,
        ticket.body,
        ticket.pagePath,
        ticket.userAgent,
        ticket.viewport,
        ticket.pageId || null,
        ticket.pageTitle || null,
        ticket.sectionId || null,
        ticket.sectionTitle || null,
        JSON.stringify(values.links),
        values.contactConsent,
        values.source,
        ticket.submitterName || null,
        ticket.submitterEmail || null,
      ],
    )
    return publicTicket(rows[0])
  }
  const now = new Date().toISOString()
  const list = readJson(ticketsPath, [])
  const row = {
    id: randomUUID(),
    ticket_number:
      list.reduce((max, item) => Math.max(max, item.ticket_number || 0), 0) + 1,
    reporter_account_id: reporterAccountId,
    kind: ticket.kind,
    severity: ticket.severity,
    title: ticket.title,
    body: ticket.body,
    page_path: ticket.pagePath,
    page_id: ticket.pageId || null,
    page_title: ticket.pageTitle || null,
    section_id: ticket.sectionId || null,
    section_title: ticket.sectionTitle || null,
    links: values.links,
    contact_consent: values.contactConsent,
    source: values.source,
    submitter_name: ticket.submitterName || null,
    submitter_email: ticket.submitterEmail || null,
    user_agent: ticket.userAgent,
    viewport: ticket.viewport,
    status: 'new',
    triage_note: null,
    github_issue_url: null,
    assignee_account_id: null,
    notes: [],
    created_at: now,
    updated_at: now,
  }
  list.unshift(row)
  writeJson(ticketsPath, list)
  return publicTicket(row)
}

export async function listMyTickets(accountId) {
  const pool = getPool()
  let tickets
  if (pool) {
    const { rows } = await pool.query(
      'SELECT * FROM feedback_tickets WHERE reporter_account_id = $1 ORDER BY created_at DESC LIMIT 50',
      [accountId],
    )
    tickets = rows.map(publicTicket)
  } else {
    tickets = readJson(ticketsPath, [])
      .filter((row) => row.reporter_account_id === accountId)
      .slice(0, 50)
      .map(publicTicket)
  }
  return Promise.all(
    tickets.map(async (ticket) =>
      reporterView(ticket, await listMessages(ticket.id)),
    ),
  )
}

/**
 * Triage queue. Reporter identity is joined in so the team can follow up.
 * Filters: status, type (`kind`), `page` (the page id the feedback was about)
 * and `assignee` (an account id or `unassigned`).
 */
export async function listTickets({
  status,
  kind,
  page,
  assignee,
  limit = 100,
} = {}) {
  const capped = Math.min(Number(limit) || 100, 200)
  const pageFilter = /^[a-z0-9][a-z0-9:_./-]{0,79}$/.test(String(page || ''))
    ? String(page)
    : null
  const assigneeFilter =
    assignee === 'unassigned' || /^[0-9a-f-]{36}$/i.test(String(assignee || ''))
      ? String(assignee)
      : null
  const pool = getPool()
  if (pool) {
    const filters = []
    const values = []
    if (status && FEEDBACK_STATUSES.includes(status)) {
      values.push(status)
      filters.push(`t.status = $${values.length}`)
    }
    if (kind && KIND_VALUES.has(kind)) {
      values.push(kind)
      filters.push(`t.kind = $${values.length}`)
    }
    if (pageFilter) {
      values.push(pageFilter)
      filters.push(`t.page_id = $${values.length}`)
    }
    if (assigneeFilter === 'unassigned') {
      filters.push('t.assignee_account_id IS NULL')
    } else if (assigneeFilter) {
      values.push(assigneeFilter)
      filters.push(`t.assignee_account_id = $${values.length}::uuid`)
    }
    values.push(capped)
    const { rows } = await pool.query(
      `${JOIN_SQL}
        ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''}
        ORDER BY t.created_at DESC
        LIMIT $${values.length}`,
      values,
    )
    return rows.map(publicTicket)
  }
  return readJson(ticketsPath, [])
    .filter((row) => !status || row.status === status)
    .filter((row) => !kind || row.kind === kind)
    .filter((row) => !pageFilter || row.page_id === pageFilter)
    .filter((row) => {
      if (!assigneeFilter) return true
      if (assigneeFilter === 'unassigned') return !row.assignee_account_id
      return row.assignee_account_id === assigneeFilter
    })
    .slice(0, capped)
    .map((row) => publicTicket(fixtureRow(row)))
}

/** Pages that have tickets, for the queue's page filter. */
export async function listTicketPages() {
  const pool = getPool()
  let rows
  if (pool) {
    ;({ rows } = await pool.query(
      `SELECT page_id, max(page_title) AS page_title, count(*)::int AS count
         FROM feedback_tickets WHERE page_id IS NOT NULL
        GROUP BY page_id ORDER BY max(page_title)`,
    ))
  } else {
    const byPage = new Map()
    for (const row of readJson(ticketsPath, [])) {
      if (!row.page_id) continue
      const entry = byPage.get(row.page_id) || {
        page_id: row.page_id,
        page_title: row.page_title,
        count: 0,
      }
      entry.count += 1
      byPage.set(row.page_id, entry)
    }
    rows = [...byPage.values()].sort((a, b) =>
      String(a.page_title).localeCompare(String(b.page_title)),
    )
  }
  return rows.map((row) => ({
    pageId: row.page_id,
    pageTitle: row.page_title,
    count: row.count,
  }))
}

function publicNote(row) {
  return {
    id: row.id,
    body: row.body,
    authorAccountId: row.author_account_id || null,
    authorName: row.author_name || null,
    createdAt: row.created_at,
  }
}

/** One ticket with its internal notes, for the queue's detail view. */
export async function getTicket(id) {
  const pool = getPool()
  if (pool) {
    if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null
    const { rows } = await pool.query(`${JOIN_SQL} WHERE t.id = $1`, [id])
    if (!rows[0]) return null
    const notes = await pool.query(
      `SELECT n.*, a.name AS author_name FROM feedback_ticket_notes n
         LEFT JOIN hub_accounts a ON a.id = n.author_account_id
        WHERE n.ticket_id = $1 ORDER BY n.created_at`,
      [id],
    )
    const ticket = publicTicket(rows[0])
    return {
      ...ticket,
      ...contactSummary(ticket),
      notes: notes.rows.map(publicNote),
      messages: await listMessages(id),
    }
  }
  const row = readJson(ticketsPath, []).find((item) => item.id === id)
  if (!row) return null
  const accounts = fixtureAccounts()
  const ticket = publicTicket(fixtureRow(row))
  return {
    ...ticket,
    ...contactSummary(ticket),
    messages: await listMessages(id),
    notes: (row.notes || []).map((note) =>
      publicNote({
        ...note,
        author_name:
          accounts.find((a) => a.id === note.author_account_id)?.name || null,
      }),
    ),
  }
}

/** Who a ticket can be assigned to: administrators and the Membership Team. */
export async function listAssignees() {
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      `SELECT id, name FROM hub_accounts
        WHERE hub_access_status = 'active'
          AND (role = 'admin' OR team_roles && ARRAY['membership_team']::text[])
        ORDER BY name`,
    )
    return rows.map((row) => ({ id: String(row.id), name: row.name }))
  }
  return fixtureAccounts()
    .filter(
      (a) =>
        (a.hub_access_status ?? a.hubAccessStatus) === 'active' &&
        (a.role === 'admin' ||
          (a.team_roles ?? a.teamRoles ?? []).includes('membership_team')),
    )
    .map((a) => ({ id: String(a.id), name: a.name }))
}

/**
 * Change a ticket. `status`, `triageNote` and `assigneeId` are each optional;
 * `assigneeId: null` clears the assignee. Only an administrator or Membership
 * Team member can be assigned.
 */
export async function updateTicket(id, { status, triageNote, assigneeId }) {
  if (status && !FEEDBACK_STATUSES.includes(status)) {
    throw validation('Invalid ticket status.')
  }
  const note = triageNote == null ? undefined : trimmed(triageNote, 2000)
  let assignee
  if (assigneeId !== undefined) {
    if (assigneeId === null || assigneeId === '') assignee = null
    else {
      const allowed = await listAssignees()
      if (!allowed.some((person) => person.id === String(assigneeId))) {
        throw validation(
          'Tickets can only be assigned to an administrator or Membership Team member.',
        )
      }
      assignee = String(assigneeId)
    }
  }
  const pool = getPool()
  if (pool) {
    if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null
    const sets = []
    const values = [id]
    if (status) {
      values.push(status)
      sets.push(`status = $${values.length}`)
    }
    if (note !== undefined) {
      values.push(note)
      sets.push(`triage_note = $${values.length}`)
    }
    if (assignee !== undefined) {
      values.push(assignee)
      sets.push(`assignee_account_id = $${values.length}::uuid`)
    }
    const { rows } = await pool.query(
      `UPDATE feedback_tickets SET ${[...sets, 'updated_at = now()'].join(', ')}
        WHERE id = $1 RETURNING id`,
      values,
    )
    if (!rows[0]) return null
    return getTicket(id)
  }
  const list = readJson(ticketsPath, [])
  const row = list.find((item) => item.id === id)
  if (!row) return null
  if (status) row.status = status
  if (note !== undefined) row.triage_note = note
  if (assignee !== undefined) row.assignee_account_id = assignee
  row.updated_at = new Date().toISOString()
  writeJson(ticketsPath, list)
  return getTicket(id)
}

/** Append an internal note. Notes are never shown to the submitter. */
export async function addTicketNote(id, authorAccountId, body) {
  const text = trimmed(body, 2000)
  if (!text) throw validation('Write a note first.')
  const pool = getPool()
  if (pool) {
    if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null
    const exists = await pool.query(
      'SELECT 1 FROM feedback_tickets WHERE id = $1',
      [id],
    )
    if (!exists.rowCount) return null
    await pool.query(
      'INSERT INTO feedback_ticket_notes (ticket_id, author_account_id, body) VALUES ($1,$2,$3)',
      [id, authorAccountId, text],
    )
    await pool.query(
      'UPDATE feedback_tickets SET updated_at = now() WHERE id = $1',
      [id],
    )
    return getTicket(id)
  }
  const list = readJson(ticketsPath, [])
  const row = list.find((item) => item.id === id)
  if (!row) return null
  row.notes = [
    ...(row.notes || []),
    {
      id: randomUUID(),
      body: text,
      author_account_id: authorAccountId,
      created_at: new Date().toISOString(),
    },
  ]
  row.updated_at = new Date().toISOString()
  writeJson(ticketsPath, list)
  return getTicket(id)
}

export async function attachGithubIssue(id, issueUrl) {
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      'UPDATE feedback_tickets SET github_issue_url = $2, updated_at = now() WHERE id = $1 RETURNING *',
      [id, issueUrl],
    )
    return publicTicket(rows[0])
  }
  const list = readJson(ticketsPath, [])
  const row = list.find((item) => item.id === id)
  if (!row) return null
  row.github_issue_url = issueUrl
  row.updated_at = new Date().toISOString()
  writeJson(ticketsPath, list)
  return publicTicket(row)
}

// ---------------------------------------------------------------------------
// Conversations with the reporter (migration 062)
// ---------------------------------------------------------------------------

const UUID = /^[0-9a-f-]{36}$/i

/** Accept a ticket id, FB-0005 or 5 and return the ticket id, or null. */
export async function resolveTicketId(idOrRef) {
  const value = String(idOrRef ?? '').trim()
  if (UUID.test(value)) return value
  const number = parseTicketRef(value)
  if (!number) return null
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      'SELECT id FROM feedback_tickets WHERE ticket_number = $1',
      [number],
    )
    return rows[0]?.id || null
  }
  return (
    readJson(ticketsPath, []).find((row) => row.ticket_number === number)?.id ||
    null
  )
}

/**
 * Whether the team may write to the reporter, and how. Contact needs the
 * reporter's "OK to contact" tick; signed-in reporters are reached in the Hub
 * (plus email when their account has one), signed-out ones by the email they
 * left. Nothing else is ever used.
 */
export function contactSummary(ticket) {
  if (!ticket) return { canContact: false, contactChannel: null }
  if (!ticket.contactConsent) {
    return {
      canContact: false,
      contactChannel: null,
      contactBlockedReason:
        'The reporter did not tick “OK to contact”. Use internal notes only.',
    }
  }
  if (ticket.reporterAccountId) {
    return {
      canContact: true,
      contactChannel: ticket.reporterEmail ? 'hub_and_email' : 'hub',
    }
  }
  if (ticket.reporterEmail) {
    return { canContact: true, contactChannel: 'email' }
  }
  return {
    canContact: false,
    contactChannel: null,
    contactBlockedReason:
      'There is no account or email to reach the reporter. Use internal notes only.',
  }
}

function publicMessage(row, { forReporter = false } = {}) {
  const base = {
    id: row.id,
    authorRole: row.author_role,
    kind: row.kind,
    body: row.body,
    linkUrl: row.link_url || null,
    createdAt: row.created_at,
  }
  if (forReporter) {
    return {
      ...base,
      authorLabel: row.author_role === 'staff' ? 'YOUNGO Hub team' : 'You',
    }
  }
  return {
    ...base,
    authorAccountId: row.author_account_id || null,
    authorName:
      row.author_name || (row.author_role === 'reporter' ? 'Reporter' : 'Team'),
    deliveredInApp: Boolean(row.delivered_in_app),
    emailStatus: row.email_status || 'not_sent',
    emailError: row.email_error || null,
  }
}

export async function listMessages(ticketId, { forReporter = false } = {}) {
  const pool = getPool()
  if (pool) {
    if (!UUID.test(String(ticketId))) return []
    const { rows } = await pool.query(
      `SELECT m.*, a.name AS author_name FROM feedback_ticket_messages m
         LEFT JOIN hub_accounts a ON a.id = m.author_account_id
        WHERE m.ticket_id = $1 ORDER BY m.created_at, m.id`,
      [ticketId],
    )
    return rows.map((row) => publicMessage(row, { forReporter }))
  }
  const row = readJson(ticketsPath, []).find((item) => item.id === ticketId)
  const accounts = fixtureAccounts()
  return (row?.messages || []).map((message) =>
    publicMessage(
      {
        ...message,
        author_name:
          accounts.find((a) => a.id === message.author_account_id)?.name ||
          null,
      },
      { forReporter },
    ),
  )
}

/** The reporter's view of a ticket: the thread without internal notes or staff names. */
export function reporterView(ticket, messages) {
  const thread = (messages || []).map((message) =>
    message.authorLabel
      ? message
      : {
          id: message.id,
          authorRole: message.authorRole,
          authorLabel:
            message.authorRole === 'staff' ? 'YOUNGO Hub team' : 'You',
          kind: message.kind,
          body: message.body,
          linkUrl: message.linkUrl,
          createdAt: message.createdAt,
        },
  )
  const hasStaffMessage = thread.some((m) => m.authorRole === 'staff')
  const closed = CLOSED_TICKET_STATUSES.includes(ticket.status)
  const openQuestion =
    ticket.status === 'needs_info'
      ? [...thread].reverse().find((m) => m.kind === 'question') || null
      : null
  return {
    ...submitterTicket(ticket),
    messages: thread,
    openQuestion,
    // A reporter writes back once the team has written to them, while the
    // ticket is open. A new idea after that is a new ticket.
    canReply: hasStaffMessage && !closed,
  }
}

function validLink(value) {
  const text = String(value ?? '').trim()
  if (!text) return null
  const result = classifyFeedbackLink(text)
  if (!result.ok) throw validation(`Link: ${result.error}`)
  return result.url.slice(0, 500)
}

/**
 * Add a message to the reporter-facing thread and apply its status effect.
 * Delivery is recorded afterwards with setMessageDelivery.
 */
export async function addMessage(
  ticketId,
  { authorRole, kind, authorAccountId = null, body, linkUrl = null },
) {
  const text = trimmed(body, MAX_MESSAGE_TEXT)
  if (!text) throw validation('Write a message first.')
  if (authorRole === 'staff' && !STAFF_MESSAGE_KINDS.includes(kind)) {
    throw validation('Invalid message type.')
  }
  if (authorRole === 'reporter' && !['reply', 'answer'].includes(kind)) {
    throw validation('Invalid message type.')
  }
  const link = validLink(linkUrl)
  const nextStatus =
    authorRole === 'reporter'
      ? kind === 'answer'
        ? 'triaged'
        : null
      : MESSAGE_STATUS_EFFECT[kind] || null
  const stamp =
    authorRole === 'reporter'
      ? 'last_reporter_message_at'
      : 'last_staff_message_at'
  const pool = getPool()
  if (pool) {
    if (!UUID.test(String(ticketId))) return null
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const locked = await client.query(
        'SELECT id FROM feedback_tickets WHERE id = $1 FOR UPDATE',
        [ticketId],
      )
      if (!locked.rowCount) {
        await client.query('ROLLBACK')
        return null
      }
      const { rows } = await client.query(
        `INSERT INTO feedback_ticket_messages
           (ticket_id, author_role, kind, author_account_id, body, link_url)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [ticketId, authorRole, kind, authorAccountId, text, link],
      )
      await client.query(
        `UPDATE feedback_tickets
            SET ${stamp} = now(), updated_at = now()
                ${nextStatus ? ', status = $2' : ''}
          WHERE id = $1`,
        nextStatus ? [ticketId, nextStatus] : [ticketId],
      )
      await client.query('COMMIT')
      return publicMessage(rows[0])
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      client.release()
    }
  }
  const list = readJson(ticketsPath, [])
  const row = list.find((item) => item.id === ticketId)
  if (!row) return null
  const now = new Date().toISOString()
  const message = {
    id: randomUUID(),
    author_role: authorRole,
    kind,
    author_account_id: authorAccountId,
    body: text,
    link_url: link,
    delivered_in_app: false,
    email_status: 'not_sent',
    email_error: null,
    created_at: now,
  }
  row.messages = [...(row.messages || []), message]
  row[stamp] = now
  if (nextStatus) row.status = nextStatus
  row.updated_at = now
  writeJson(ticketsPath, list)
  return publicMessage(message)
}

export async function setMessageDelivery(
  messageId,
  { deliveredInApp = false, emailStatus = 'not_sent', emailError = null },
) {
  const error = emailError ? String(emailError).slice(0, 300) : null
  const pool = getPool()
  if (pool) {
    await pool.query(
      `UPDATE feedback_ticket_messages
          SET delivered_in_app = $2, email_status = $3, email_error = $4
        WHERE id = $1`,
      [messageId, Boolean(deliveredInApp), emailStatus, error],
    )
    return
  }
  const list = readJson(ticketsPath, [])
  for (const row of list) {
    const message = (row.messages || []).find((m) => m.id === messageId)
    if (!message) continue
    message.delivered_in_app = Boolean(deliveredInApp)
    message.email_status = emailStatus
    message.email_error = error
    writeJson(ticketsPath, list)
    return
  }
}

/** Ticket counts per status for the queue's filter pills. */
export async function statusCounts() {
  const counts = Object.fromEntries(FEEDBACK_STATUSES.map((s) => [s, 0]))
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      'SELECT status, count(*)::int AS count FROM feedback_tickets GROUP BY status',
    )
    for (const row of rows) counts[row.status] = row.count
  } else {
    for (const row of readJson(ticketsPath, [])) {
      counts[row.status] = (counts[row.status] || 0) + 1
    }
  }
  counts.all = Object.values(counts).reduce((sum, n) => sum + n, 0)
  return counts
}

// Signed-out reporters read and answer their ticket through an emailed link:
// /feedback/t/<ticket id>.<signature>. The signature is an HMAC of the ticket
// id and reporter_token_version, so bumping the version revokes old links.
function tokenSecret(env) {
  const value = String(
    env.FEEDBACK_TOKEN_SECRET || env.EMAIL_UNSUBSCRIBE_SECRET || '',
  ).trim()
  if (value) return value
  if (env.NODE_ENV === 'production') {
    throw new Error('EMAIL_UNSUBSCRIBE_SECRET is required in production.')
  }
  return 'youngo-development-feedback-secret'
}

function tokenSignature(ticketId, version, env) {
  return createHmac('sha256', tokenSecret(env))
    .update(`feedback-ticket:${ticketId}:${version}`)
    .digest('base64url')
    .slice(0, 32)
}

export function reporterToken(ticket, env = process.env) {
  return `${ticket.id}.${tokenSignature(ticket.id, ticket.reporterTokenVersion || 1, env)}`
}

/** The ticket a reporter link points at, or null when the link is not valid. */
export async function ticketForReporterToken(token, env = process.env) {
  const [id, supplied, extra] = String(token || '').split('.')
  if (!id || !supplied || extra !== undefined || !UUID.test(id)) return null
  const ticket = await getTicket(id)
  // Only signed-out reporters who allowed contact have a link.
  if (!ticket || ticket.reporterAccountId || !ticket.contactConsent) return null
  const expected = Buffer.from(
    tokenSignature(id, ticket.reporterTokenVersion || 1, env),
  )
  const given = Buffer.from(supplied)
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return null
  return ticket
}

/** Revoke every emailed link for a ticket. */
export async function rotateReporterToken(ticketId) {
  const pool = getPool()
  if (pool) {
    await pool.query(
      'UPDATE feedback_tickets SET reporter_token_version = reporter_token_version + 1 WHERE id = $1',
      [ticketId],
    )
    return
  }
  const list = readJson(ticketsPath, [])
  const row = list.find((item) => item.id === ticketId)
  if (!row) return
  row.reporter_token_version = (row.reporter_token_version || 1) + 1
  writeJson(ticketsPath, list)
}
