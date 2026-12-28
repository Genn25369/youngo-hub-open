// Weekly Negotiations MCP digest for working groups.
//
// Pulls public COP/SB documents for each seeded negotiation track through the
// read-only Negotiations MCP, caches them by immutable document version id and
// proposes one cited collective-brain candidate per working group. Nothing is
// published: a candidate sits in the working group's review queue until a
// contact, lead or Hub admin accepts it and a person applies it. Reviewers are
// told in-app only.
import { createHash } from 'node:crypto'
import { getPool } from './db.js'
import { recordAudit } from './audit.js'
import {
  addServiceSourceVersion,
  proposeServiceUpdate,
  registerServiceSource,
} from './collectiveBrain.js'
import { createInboxNotification } from './notifications/inbox.js'
import { workingGroupLabel } from '../../shared/workingGroups.js'
import {
  createNegotiationsMcpClient,
  negotiationsMcpConfigured,
} from './negotiationsMcp.js'

export const DIGEST_SERVICE = 'negotiations-digest'
export const BRIEFING_FORMAT = 'wg-negotiation-briefing-v2'
export const DEFAULT_SINCE = '2026-11-01'
const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const LOCK_KEY = 'negotiations_digest'

export const CAPS = Object.freeze({
  adopted: 6,
  report: 2,
  lineage: 3,
  youth: 4,
  draft: 3,
  news: 2,
  carried: 8,
  total: 20,
})

// Session documents without a publication date are dated by symbol.
const SESSION_PATTERN =
  /cop\s*31|cma\s*8|cmp\s*21|\.cop31\.|\.cma8\.|\.cmp21\./i

// Publisher signals carry no track, so they are matched to working groups by
// title. COP31 outcome round-ups go to every group.
const NEWS_TERMS = {
  ace: /education|empowerment|\bACE\b|public participation|awareness|youth/i,
  adaptation: /adapt|resilien|\bGGA\b|national adaptation/i,
  finance: /financ|\bfund|NCQG|article 6|carbon market|markets/i,
  'just-transition': /just transition|workers|transition work programme/i,
  agriculture: /food|agricultur|farm/i,
  technology: /technolog|innovation|\bCTCN\b/i,
}
const NEWS_ALL = /COP\s*31.*(outcome|agreed|deal|key)|COP\s*31\s*(fail|wrap)/i

const YOUTH_STANDINGS = ['adopted-operative', 'adopted-other', 'draft']

/** Private working-group workspaces never enter a Hub feed. */
export function isPrivateDocument(doc) {
  const id = String(doc?.id ?? doc?.documentId ?? '')
  const title = String(doc?.title ?? '')
  if (/^youngo-energy/i.test(id)) return true
  if (/youngo[\s-]*energy/i.test(title)) return true
  if (doc?.workspace || doc?.workspaceId) return true
  if (doc?.visibility && doc.visibility !== 'public') return true
  return false
}

export function classifyStanding(documentStatus) {
  const value = String(documentStatus ?? '').toLowerCase()
  if (!value) return 'other'
  if (value.includes('submission')) return 'submission'
  if (
    value.includes('adopted') ||
    value === 'treaty-text' ||
    value === 'approved-technical-standard'
  )
    return 'adopted'
  if (value.startsWith('draft') || value.includes('informal-note'))
    return 'draft'
  if (value === 'in-session-draft-text') return 'draft'
  if (
    [
      'session-report',
      'session-report-addendum',
      'final-report-addendum',
      'presidencies-report',
    ].includes(value)
  )
    return 'report'
  return 'other'
}

function toDate(value) {
  const text = String(value ?? '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null
}

function clip(value, max) {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

function stripEmails(value) {
  return String(value ?? '').replace(
    /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi,
    '[address removed]',
  )
}

function label(doc) {
  return doc.symbol || doc.documentId
}

function draftDecisionNote(doc) {
  return /\/L\.\d+/.test(String(doc.symbol || ''))
    ? ' This is the decision text as proposed at the session. Its adoption is not recorded in the corpus yet; the adopted decision will be published in the session report addendum.'
    : ''
}

/**
 * Builds the claims for one working group from already-selected material.
 * Pure: no I/O. Every claim cites one passage line; drafts are labelled as
 * not adopted and publisher news as not UNFCCC text.
 */
export function buildDigest({
  wgSlug,
  documents = [],
  chains = [],
  mentions = [],
  signals = [],
  signalSources = [],
  carried = [],
}) {
  const docs = documents.filter((doc) => !isPrivateDocument(doc))
  const byStanding = (standing) =>
    docs
      .filter((doc) => doc.standing === standing)
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
  const lines = []
  const claims = []
  const counts = {
    adopted: 0,
    report: 0,
    lineage: 0,
    youth: 0,
    draft: 0,
    news: 0,
    carried: 0,
  }
  const add = (kind, field, text, caveat) => {
    const locator = `${kind}-${lines.length + 1}`
    const line = clip(stripEmails(text), 1900)
    lines.push({ locator, text: line })
    claims.push({ field, text: line, caveat: clip(caveat, 1900), locator })
    counts[kind] += 1
  }

  const carriedClaims = carried.slice(0, CAPS.carried)
  const budget = CAPS.total - carriedClaims.length

  for (const doc of byStanding('adopted').slice(0, CAPS.adopted))
    add(
      'adopted',
      'progress',
      `Adopted: ${label(doc)} — ${doc.title}${doc.date ? ` (${doc.date})` : ''}. ${doc.sourceUrl || ''}`,
      `Adopted text (${doc.documentStatus}). Source: ${doc.sourceUrl || label(doc)}`,
    )
  for (const doc of byStanding('report').slice(0, CAPS.report))
    add(
      'report',
      'progress',
      `Session report: ${label(doc)} — ${doc.title}${doc.date ? ` (${doc.date})` : ''}. ${doc.sourceUrl || ''}`,
      `Official session report (${doc.documentStatus}). Source: ${doc.sourceUrl || label(doc)}`,
    )

  const selectedVersions = new Set(docs.map((doc) => doc.versionId))
  const chainsUsed = new Set()
  for (const chain of chains) {
    if (counts.lineage >= CAPS.lineage) break
    const members = (chain.members || []).filter(
      (member) => !isPrivateDocument(member),
    )
    if (members.length < 2) continue
    if (!members.some((member) => selectedVersions.has(member.versionId)))
      continue
    const first = members[0]
    const last = members[members.length - 1]
    const lastStanding = classifyStanding(last.documentStatus)
    const change = chain.change
      ? ` Last step (${chain.change.fromLabel} → ${chain.change.toLabel}): ${chain.change.changed} paragraphs changed, ${chain.change.added} added, ${chain.change.removed} removed.`
      : ''
    add(
      'lineage',
      'progress',
      `Text evolution: ${chain.title} — ${members.length} versions, ${first.label || first.symbol}${first.dated ? ` (${String(first.dated).slice(0, 10)})` : ''} to ${last.label || last.symbol}${last.dated ? ` (${String(last.dated).slice(0, 10)})` : ''}.${change} ${last.sourceUrl || ''}`,
      lastStanding === 'adopted'
        ? `Draft-to-adopted lineage. The latest version is adopted text. Source: ${last.sourceUrl || last.symbol}`
        : `Draft lineage. The latest version is still a draft, not adopted text. Source: ${last.sourceUrl || last.symbol}`,
    )
    chainsUsed.add(chain.id)
  }

  const seenMention = new Set()
  for (const mention of mentions) {
    if (counts.youth >= CAPS.youth) break
    if (isPrivateDocument(mention)) continue
    if (seenMention.has(mention.versionId)) continue
    seenMention.add(mention.versionId)
    const adopted = String(mention.standing || '').startsWith('adopted')
    const where = mention.unit?.number
      ? `${mention.unit.kind || 'paragraph'} ${mention.unit.number}`
      : `page ${mention.page ?? '?'}`
    const context = mention.context
      ? `${mention.context.clippedBefore ? '…' : ''}${String(mention.context.before || '').slice(-180)}${mention.context.match || mention.term}${String(mention.context.after || '').slice(0, 180)}${mention.context.clippedAfter ? '…' : ''}`
      : mention.text
    add(
      'youth',
      adopted ? 'progress' : 'next_steps',
      `Youth mention (${mention.topic}) in ${mention.symbol || mention.documentId}, ${where}: "${clip(context, 420)}"`,
      adopted
        ? `Adopted text (${mention.standing}). Source: ${mention.sourceUrl || mention.symbol}`
        : `Draft – not adopted. The wording may have changed before adoption. Source: ${mention.sourceUrl || mention.symbol}`,
    )
  }

  const draftChains = new Set()
  const draftsShown = byStanding('draft').filter((doc) => {
    if (!doc.chainId) return true
    if (chainsUsed.has(doc.chainId) || draftChains.has(doc.chainId))
      return false
    draftChains.add(doc.chainId)
    return true
  })
  for (const doc of draftsShown.slice(0, CAPS.draft))
    add(
      'draft',
      'next_steps',
      `Draft, not adopted: ${label(doc)} — ${doc.title}${doc.date ? ` (${doc.date})` : ''}. ${doc.sourceUrl || ''}`,
      `Draft – not adopted (${doc.documentStatus}).${draftDecisionNote(doc)} Source: ${doc.sourceUrl || label(doc)}`,
    )

  const brokenFeeds = [
    ...new Set(
      signalSources
        .filter(
          (source) =>
            !['ok', 'manually-verified-catalog'].includes(source.status),
        )
        .map((source) => `${source.publisher} (${source.status})`),
    ),
  ]
  const terms = NEWS_TERMS[wgSlug]
  const relevantNews = signals.filter(
    (signal) =>
      (terms && terms.test(signal.title || '')) ||
      NEWS_ALL.test(signal.title || ''),
  )
  for (const signal of relevantNews.slice(0, CAPS.news))
    add(
      'news',
      'progress',
      `${signal.publisher} (${toDate(signal.published) || 'undated'}): ${signal.title} — ${signal.url}`,
      `Publisher reporting, not UNFCCC text.${brokenFeeds.length ? ` Feeds not delivering this week: ${brokenFeeds.join(', ')}.` : ''}`,
    )

  // Keep the cap: lowest-priority claims (news, drafts) are dropped first.
  const order = ['adopted', 'report', 'lineage', 'youth', 'draft', 'news']
  const kept = claims
    .map((claim, index) => ({ claim, index }))
    .sort(
      (a, b) =>
        order.indexOf(a.claim.locator.split('-')[0]) -
          order.indexOf(b.claim.locator.split('-')[0]) || a.index - b.index,
    )
    .slice(0, Math.max(budget, 0))
    .sort((a, b) => a.index - b.index)
    .map((item) => item.claim)
  const keptLocators = new Set(kept.map((claim) => claim.locator))
  for (const claim of claims)
    if (!keptLocators.has(claim.locator))
      counts[claim.locator.split('-')[0]] -= 1
  counts.carried = carriedClaims.length
  return {
    lines: lines.filter((line) => keptLocators.has(line.locator)),
    claims: kept,
    carried: carriedClaims,
    counts,
    brokenFeeds,
  }
}

export function digestBody({ wgSlug, period, lines }) {
  return [
    `Negotiations MCP digest for ${workingGroupLabel(wgSlug)}. ${period}.`,
    'Public UNFCCC documents and publisher reporting, generated automatically. Not reviewed.',
    ...lines.map((line) => line.text),
  ].join('\n')
}

// ---------------------------------------------------------------- I/O ----

async function paginate(fetchPage, { pageSize, maxPages = 40 }) {
  const items = []
  let offset = 0
  for (let page = 0; page < maxPages; page += 1) {
    const result = await fetchPage(offset, pageSize)
    const batch = Array.isArray(result?.items)
      ? result.items
      : Array.isArray(result?.documents)
        ? result.documents
        : Array.isArray(result?.chains)
          ? result.chains
          : []
    items.push(...batch)
    const next = result?.nextOffset
    if (next == null || next <= offset || !batch.length) break
    offset = next
  }
  return items
}

export async function loadDigestTracks(pool) {
  const { rows } = await pool.query(
    `SELECT t.slug, t.source_tracks, w.working_group_slug
       FROM negotiation_tracks t
       JOIN negotiation_track_working_groups w ON w.track_id = t.id
      WHERE cardinality(t.source_tracks) > 0
        AND t.activity_status <> 'archived'
      ORDER BY w.working_group_slug`,
  )
  return rows.map((row) => ({
    trackSlug: row.slug,
    wgSlug: row.working_group_slug,
    sourceTracks: row.source_tracks,
  }))
}

async function cacheDocuments(pool, runId, sourceTrack, items, lineageDates) {
  const stored = []
  for (const item of items) {
    if (isPrivateDocument(item)) continue
    if (!item?.versionId || !item?.id) continue
    const standing = classifyStanding(item.documentStatus)
    const date =
      toDate(item.publicationTime) || toDate(lineageDates.get(item.versionId))
    const { rows } = await pool.query(
      `INSERT INTO negotiation_digest_documents(
         version_id, document_id, source_track, title, document_status,
         standing, symbol, publication_date, source_url, metadata, first_seen_run
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (version_id) DO UPDATE SET last_seen_at = now()
       RETURNING version_id, first_seen_run, first_seen_at,
                 (xmax = 0) AS inserted`,
      [
        item.versionId,
        item.id,
        sourceTrack,
        clip(item.title || item.id, 500),
        item.documentStatus || null,
        standing,
        item.documentSymbol || item.decisionSymbol || null,
        date,
        item.sourceUrl || null,
        {
          decisionSymbol: item.decisionSymbol || null,
          blocks: item.blocks ?? null,
        },
        runId,
      ],
    )
    stored.push({
      versionId: item.versionId,
      documentId: item.id,
      title: clip(item.title || item.id, 300),
      documentStatus: item.documentStatus || null,
      standing,
      symbol: item.documentSymbol || item.decisionSymbol || null,
      date,
      sourceUrl: item.sourceUrl || null,
      firstSeenAt: rows[0].first_seen_at,
      inserted: rows[0].inserted,
    })
  }
  return stored
}

async function lastReviewedDigestAt(pool, wgSlug) {
  const { rows } = await pool.query(
    `SELECT max(created_at) AS at FROM collective_candidates
      WHERE wg_slug = $1 AND proposer_service = $2
        AND state IN ('applied', 'rejected')`,
    [wgSlug, DIGEST_SERVICE],
  )
  return rows[0]?.at || null
}

export function selectDocuments(documents, { windowStart, since }) {
  return documents.filter((doc) => {
    if (!['adopted', 'report', 'draft'].includes(doc.standing)) return false
    if (windowStart) return new Date(doc.firstSeenAt) > new Date(windowStart)
    if (doc.date) return doc.date >= since
    return SESSION_PATTERN.test(`${doc.symbol || ''} ${doc.documentId}`)
  })
}

async function currentBriefing(pool, wgSlug) {
  const briefing = await pool.query(
    `SELECT id FROM collective_briefings WHERE wg_slug = $1
      ORDER BY version_number DESC LIMIT 1`,
    [wgSlug],
  )
  const id = briefing.rows[0]?.id || null
  if (!id) return { id: null, carried: [] }
  // Claims a person wrote are carried into the digest candidate so applying it
  // does not wipe the group's own priorities. Earlier digest claims are not.
  const { rows } = await pool.query(
    `SELECT c.field, c.claim_text, c.caveat, c.passage_id
       FROM collective_claims c
       JOIN collective_passages p ON p.id = c.passage_id
       JOIN collective_source_versions v ON v.id = p.source_version_id
       JOIN collective_sources s ON s.id = v.source_id
      WHERE c.briefing_id = $1 AND s.status = 'active'
        AND s.service_name IS DISTINCT FROM $2
      ORDER BY c.position`,
    [id, DIGEST_SERVICE],
  )
  return {
    id,
    carried: rows.map((row) => ({
      field: row.field,
      text: row.claim_text,
      caveat: row.caveat,
      passageId: row.passage_id,
    })),
  }
}

async function digestSource(pool, wgSlug) {
  const { rows } = await pool.query(
    `SELECT id FROM collective_sources
      WHERE wg_slug = $1 AND service_name = $2 AND status = 'active'
      ORDER BY created_at LIMIT 1`,
    [wgSlug, DIGEST_SERVICE],
  )
  if (rows[0]) return rows[0].id
  const created = await registerServiceSource({
    wgSlug,
    title: `Negotiations MCP digest — ${workingGroupLabel(wgSlug)}`,
    audience: 'public',
    serviceName: DIGEST_SERVICE,
  })
  return created.sourceId
}

async function reviewers(pool, wgSlug) {
  const { rows } = await pool.query(
    `SELECT DISTINCT account_id FROM account_assignments
      WHERE scope_type = 'working_group' AND scope_id = $1
        AND role IN ('contact', 'lead') AND status = 'active'
        AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())`,
    [wgSlug],
  )
  return rows.map((row) => row.account_id)
}

async function notifyReviewers(pool, { wgSlug, candidateId, claimCount }) {
  let created = 0
  for (const accountId of await reviewers(pool, wgSlug)) {
    const result = await createInboxNotification({
      accountId,
      category: 'action_point',
      kind: 'collective_digest_review',
      title: 'Negotiations digest waiting for review',
      body: `${claimCount} cited items for ${workingGroupLabel(wgSlug)} from public COP documents and news. Members see nothing until a contact or lead accepts it and someone other than the proposer applies it.`,
      actionUrl: `/workspace/${wgSlug}`,
      actionLabel: 'Review digest',
      sourceType: 'collective_candidate',
      sourceId: candidateId,
      deduplicationKey: `negotiations-digest:${candidateId}:${accountId}`,
    })
    if (result.created) created += 1
  }
  return created
}

async function lineageFor(mcp, sourceTrack) {
  const chains = await paginate(
    (offset, limit) =>
      mcp.callTool('list_text_lineage', { track: sourceTrack, offset, limit }),
    { pageSize: 50, maxPages: 10 },
  )
  return chains.filter((chain) => Array.isArray(chain?.members))
}

async function youthMentionsFor(mcp, sourceTrack, versionIds) {
  const found = []
  for (const standing of YOUTH_STANDINGS) {
    const items = await paginate(
      (offset, limit) =>
        mcp.callTool('list_youth_mentions', {
          track: sourceTrack,
          standing,
          offset,
          limit,
        }),
      { pageSize: 100, maxPages: 5 },
    )
    for (const item of items)
      if (versionIds.has(item.versionId)) found.push(item)
  }
  const rank = { 'adopted-operative': 0, 'adopted-other': 1, draft: 2 }
  return found.sort(
    (a, b) =>
      (rank[a.standing] ?? 3) - (rank[b.standing] ?? 3) ||
      (a.role === 'operative' ? 0 : 1) - (b.role === 'operative' ? 0 : 1),
  )
}

async function addChange(mcp, chain) {
  const members = chain.members
  const from = members[members.length - 2]
  const to = members[members.length - 1]
  try {
    const result = await mcp.callTool('compare_draft_versions', {
      chain: chain.id,
      fromDocumentId: from.documentId,
      fromVersionId: from.versionId,
      toDocumentId: to.documentId,
      toVersionId: to.versionId,
      limit: 1,
    })
    const summary = result?.summary || {}
    return {
      ...chain,
      change: {
        fromLabel: from.label || from.symbol,
        toLabel: to.label || to.symbol,
        changed: summary.changed ?? 0,
        added: summary.added ?? 0,
        removed: summary.removed ?? 0,
      },
    }
  } catch {
    return chain
  }
}

function periodLabel({ windowStart, since, today }) {
  const from = windowStart ? toDate(new Date(windowStart).toISOString()) : since
  return `Negotiations digest, ${from} to ${today}`
}

/** One full digest run. Returns a per-group summary; never publishes. */
export async function runNegotiationDigest({
  trigger = 'manual',
  mcp = null,
  env = process.env,
  now = new Date(),
} = {}) {
  const pool = getPool()
  if (!pool) throw new Error('Negotiations digest needs PostgreSQL.')
  const client = mcp || createNegotiationsMcpClient({ env })
  const since = toDate(env.NEGOTIATIONS_DIGEST_SINCE) || DEFAULT_SINCE
  const today = toDate(now.toISOString())
  const lock = await pool.connect()
  let locked = false
  try {
    const got = await lock.query(
      'SELECT pg_try_advisory_lock(hashtext($1)) AS ok',
      [LOCK_KEY],
    )
    locked = Boolean(got.rows[0]?.ok)
    if (!locked) return { status: 'skipped', reason: 'already_running' }
    const run = await pool.query(
      `INSERT INTO negotiation_digest_runs(trigger, since_date)
       VALUES ($1, $2) RETURNING id`,
      [trigger, since],
    )
    const runId = run.rows[0].id
    const summary = { groups: {}, mcpCalls: 0 }
    let failures = 0
    try {
      const tracks = await loadDigestTracks(pool)
      const signalResult = await client.callTool('search_publisher_signals', {
        limit: 20,
      })
      const signalSources = Array.isArray(signalResult?.sources)
        ? signalResult.sources
        : []
      const allSignals = Array.isArray(signalResult?.items)
        ? signalResult.items
        : []
      summary.feeds = signalSources.map((source) => ({
        publisher: source.publisher,
        status: source.status,
      }))
      for (const track of tracks) {
        const group = { trackSlug: track.trackSlug }
        summary.groups[track.wgSlug] = group
        try {
          const documents = []
          let chains = []
          for (const sourceTrack of track.sourceTracks) {
            const trackChains = await lineageFor(client, sourceTrack)
            chains.push(...trackChains)
            const lineageDates = new Map()
            const chainOf = new Map()
            for (const chain of trackChains)
              for (const member of chain.members) {
                lineageDates.set(member.versionId, member.dated)
                chainOf.set(member.versionId, chain.id)
              }
            const items = await paginate(
              (offset, limit) =>
                client.callTool('list_documents', {
                  track: sourceTrack,
                  offset,
                  limit,
                }),
              { pageSize: 50, maxPages: 40 },
            )
            const stored = await cacheDocuments(
              pool,
              runId,
              sourceTrack,
              items,
              lineageDates,
            )
            for (const doc of stored)
              documents.push({ ...doc, chainId: chainOf.get(doc.versionId) })
          }
          const windowStart = await lastReviewedDigestAt(pool, track.wgSlug)
          const selected = selectDocuments(documents, { windowStart, since })
          const versionIds = new Set(selected.map((doc) => doc.versionId))
          group.documentsSeen = documents.length
          group.documentsSelected = selected.length
          const mentions = []
          for (const sourceTrack of track.sourceTracks)
            mentions.push(
              ...(await youthMentionsFor(client, sourceTrack, versionIds)),
            )
          chains = chains.filter(
            (chain) =>
              chain.members.length >= 2 &&
              chain.members.some((member) => versionIds.has(member.versionId)),
          )
          const compared = []
          for (const chain of chains.slice(0, CAPS.lineage))
            compared.push(await addChange(client, chain))
          const windowDate = windowStart
            ? toDate(new Date(windowStart).toISOString())
            : since
          const signals = allSignals.filter(
            (signal) => (toDate(signal.published) || '') >= windowDate,
          )
          const base = await currentBriefing(pool, track.wgSlug)
          const digest = buildDigest({
            wgSlug: track.wgSlug,
            documents: selected,
            chains: compared,
            mentions,
            signals,
            signalSources,
            carried: base.carried,
          })
          group.counts = digest.counts
          if (!digest.claims.length) {
            group.result = 'nothing_new'
            continue
          }
          const key = `${DIGEST_SERVICE}:${track.wgSlug}:${createHash('sha256')
            .update(`${base.id || 'none'}\n`)
            .update(digest.lines.map((line) => line.text).join('\n'))
            .digest('hex')
            .slice(0, 32)}`
          const existing = await pool.query(
            `SELECT id, state FROM collective_candidates
              WHERE proposer_service = $1 AND idempotency_key = $2`,
            [DIGEST_SERVICE, key],
          )
          if (existing.rows[0]) {
            group.result = 'unchanged'
            group.candidateId = existing.rows[0].id
            group.state = existing.rows[0].state
            continue
          }
          const period = periodLabel({ windowStart, since, today })
          const sourceId = await digestSource(pool, track.wgSlug)
          const version = await addServiceSourceVersion({
            sourceId,
            wgSlug: track.wgSlug,
            title: `${period} (run ${runId.slice(0, 8)})`,
            body: digestBody({
              wgSlug: track.wgSlug,
              period,
              lines: digest.lines,
            }),
            passages: digest.lines.map((line) => ({
              locator: `${runId}:${line.locator}`,
              excerpt: line.text,
            })),
            serviceName: DIGEST_SERVICE,
          })
          const passageByLocator = new Map(
            version.passages.map((passage) => [passage.locator, passage.id]),
          )
          const proposal = await proposeServiceUpdate({
            wgSlug: track.wgSlug,
            baseVersionId: base.id,
            reportingPeriod: period,
            claims: [
              ...base.carried,
              ...digest.claims.map((claim) => ({
                field: claim.field,
                text: claim.text,
                caveat: claim.caveat,
                passageId: passageByLocator.get(`${runId}:${claim.locator}`),
              })),
            ],
            serviceName: DIGEST_SERVICE,
            idempotencyKey: key,
          })
          // The new digest is cumulative, so it replaces any still waiting.
          const superseded = await pool.query(
            `UPDATE collective_candidates SET state = 'stale'
              WHERE wg_slug = $1 AND proposer_service = $2 AND id <> $3
                AND state = 'proposed'
                AND draft_revision = 0
                AND COALESCE(payload->>'format', '') <> $4`,
            [
              track.wgSlug,
              DIGEST_SERVICE,
              proposal.candidateId,
              BRIEFING_FORMAT,
            ],
          )
          group.result = 'proposed'
          group.candidateId = proposal.candidateId
          group.claims = digest.claims.length + base.carried.length
          group.superseded = superseded.rowCount
          group.notified = await notifyReviewers(pool, {
            wgSlug: track.wgSlug,
            candidateId: proposal.candidateId,
            claimCount: digest.claims.length,
          })
        } catch (error) {
          failures += 1
          group.result = 'failed'
          group.error = String(error?.code || error?.name || 'error').slice(
            0,
            80,
          )
        }
      }
      summary.mcpCalls = client.calls ?? null
      const status = failures
        ? failures === tracks.length && tracks.length
          ? 'failed'
          : 'partial'
        : 'succeeded'
      await pool.query(
        `UPDATE negotiation_digest_runs
            SET status = $2, summary = $3, finished_at = now()
          WHERE id = $1`,
        [runId, status, summary],
      )
      await recordAudit({
        actorId: null,
        action: 'negotiations.digest_run',
        targetType: 'negotiation_digest_run',
        targetId: runId,
        after: { status, trigger },
      }).catch(() => {})
      return { status, runId, summary }
    } catch (error) {
      await pool.query(
        `UPDATE negotiation_digest_runs
            SET status = 'failed', error_code = $2, summary = $3,
                finished_at = now()
          WHERE id = $1`,
        [
          runId,
          String(error?.code || error?.name || 'error').slice(0, 80),
          summary,
        ],
      )
      throw error
    }
  } finally {
    if (locked)
      await lock
        .query('SELECT pg_advisory_unlock(hashtext($1))', [LOCK_KEY])
        .catch(() => {})
    lock.release()
  }
}

export function digestEnabled(env = process.env) {
  return (
    env.NEGOTIATIONS_DIGEST_ENABLED === '1' && negotiationsMcpConfigured(env)
  )
}

/** Worker hook: runs at most once a week; failures never reach the loop. */
export async function runNegotiationDigestIfDue({
  env = process.env,
  now = new Date(),
} = {}) {
  if (!digestEnabled(env)) return { status: 'disabled' }
  const pool = getPool()
  if (!pool) return { status: 'disabled' }
  const { rows } = await pool.query(
    `SELECT max(started_at) FILTER (WHERE status IN ('succeeded','partial')) AS done,
            max(started_at) FILTER (WHERE status = 'running') AS running,
            max(started_at) FILTER (WHERE status = 'failed') AS failed
       FROM negotiation_digest_runs`,
  )
  const last = rows[0] || {}
  const age = (value) => (value ? now - new Date(value) : Infinity)
  if (age(last.running) < 2 * 60 * 60 * 1000) return { status: 'running' }
  if (age(last.done) < WEEK_MS - 60 * 60 * 1000) return { status: 'not_due' }
  // After a failure wait six hours before trying again.
  if (age(last.failed) < 6 * 60 * 60 * 1000) return { status: 'backoff' }
  return runNegotiationDigest({ trigger: 'schedule', env, now })
}
