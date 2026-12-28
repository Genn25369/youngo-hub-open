import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  CAPS,
  buildDigest,
  classifyStanding,
  isPrivateDocument,
  runNegotiationDigestIfDue,
  selectDocuments,
} from '../server/lib/negotiationDigest.js'
import {
  createNegotiationsMcpClient,
  readToken,
} from '../server/lib/negotiationsMcp.js'

const databaseUrl = process.env.TEST_DATABASE_URL

test('document statuses map to adopted, report, draft or excluded', () => {
  assert.equal(classifyStanding('published-adopted-decision'), 'adopted')
  assert.equal(classifyStanding('adopted-decision-advance-version'), 'adopted')
  assert.equal(classifyStanding('treaty-text'), 'adopted')
  assert.equal(classifyStanding('session-report-addendum'), 'report')
  assert.equal(classifyStanding('final-report-addendum'), 'report')
  assert.equal(classifyStanding('draft-decision'), 'draft')
  assert.equal(classifyStanding('draft-decisions'), 'draft')
  assert.equal(classifyStanding('draft-report'), 'draft')
  assert.equal(classifyStanding('informal-note'), 'draft')
  assert.equal(classifyStanding('presidency-informal-note'), 'draft')
  assert.equal(classifyStanding('party-submission'), 'submission')
  assert.equal(classifyStanding('observer-submission'), 'submission')
  assert.equal(classifyStanding('provisional-agenda'), 'other')
  assert.equal(classifyStanding(null), 'other')
})

test('the private YOUNGO Energy workspace never counts as a document', () => {
  assert.equal(
    isPrivateDocument({ id: 'youngo-energy-nfm-8aad337ef512' }),
    true,
  )
  assert.equal(isPrivateDocument({ documentId: 'YOUNGO-energy-x' }), true)
  assert.equal(
    isPrivateDocument({ id: 'x', title: 'YOUNGO Energy notes' }),
    true,
  )
  assert.equal(isPrivateDocument({ id: 'x', workspace: 'w' }), true)
  assert.equal(
    isPrivateDocument({ id: 'ace-1503-youngo-dialogue', title: 'YOUNGO' }),
    false,
  )
})

function doc(overrides) {
  return {
    versionId: randomUUID(),
    documentId: overrides.documentId || randomUUID(),
    title: 'Technology implementation programme',
    documentStatus: 'published-adopted-decision',
    standing: 'adopted',
    symbol: 'FCCC/CP/2026/10/Add.1',
    date: '2026-11-22',
    sourceUrl: 'https://unfccc.int/documents/1',
    ...overrides,
  }
}

test('digest claims label adopted text, drafts and news and respect caps', () => {
  const documents = [
    ...Array.from({ length: 9 }, (_, index) =>
      doc({ symbol: `FCCC/CP/2026/10/Add.${index}` }),
    ),
    doc({
      standing: 'draft',
      documentStatus: 'draft-decision',
      symbol: 'FCCC/CP/2026/L.5',
    }),
    doc({
      standing: 'report',
      documentStatus: 'session-report',
      symbol: 'FCCC/CP/2026/10',
    }),
    doc({ documentId: 'youngo-energy-nfm-1', title: 'Private energy note' }),
  ]
  const result = buildDigest({
    wgSlug: 'technology',
    documents,
    signals: [
      {
        publisher: 'Carbon Brief',
        title: 'COP31: Key outcomes agreed at the UN climate talks',
        url: 'https://www.carbonbrief.org/cop31',
        published: '2026-11-23T10:00:00Z',
      },
      {
        publisher: 'IPCC',
        title: 'Unrelated plenary item',
        url: 'https://www.ipcc.ch/x',
        published: '2026-11-23',
      },
    ],
    signalSources: [
      { publisher: 'Carbon Brief', status: 'ok' },
      { publisher: 'ENB', status: 'blocked' },
      { publisher: 'IISD', status: 'empty' },
    ],
  })
  assert.equal(result.counts.adopted, CAPS.adopted)
  assert.equal(result.counts.report, 1)
  assert.equal(result.counts.draft, 1)
  assert.equal(result.counts.news, 1)
  assert.ok(result.claims.length <= CAPS.total)
  const text = result.claims.map((claim) => claim.text).join('\n')
  assert.doesNotMatch(text, /Private energy note|youngo-energy/i)
  const draft = result.claims.find((claim) => /L\.5/.test(claim.text))
  assert.equal(draft.field, 'next_steps')
  assert.match(draft.text, /^Draft, not adopted/)
  assert.match(draft.caveat, /Draft – not adopted/)
  assert.match(draft.caveat, /adoption is not recorded/)
  const adopted = result.claims.find((claim) => /^Adopted:/.test(claim.text))
  assert.equal(adopted.field, 'progress')
  assert.match(adopted.caveat, /^Adopted text/)
  const news = result.claims.find((claim) => /Carbon Brief/.test(claim.text))
  assert.match(news.caveat, /not UNFCCC text/)
  assert.match(news.caveat, /ENB \(blocked\)/)
  assert.match(news.caveat, /IISD \(empty\)/)
  for (const claim of result.claims)
    assert.ok(result.lines.some((line) => line.text === claim.text))
})

test('carried claims keep their place inside the 20-claim cap', () => {
  const carried = Array.from({ length: 12 }, (_, index) => ({
    field: 'priorities',
    text: `Priority ${index}`,
    caveat: 'Written by the group.',
    passageId: randomUUID(),
  }))
  const documents = Array.from({ length: 20 }, () => doc({}))
  const result = buildDigest({ wgSlug: 'technology', documents, carried })
  assert.equal(result.carried.length, CAPS.carried)
  assert.ok(result.claims.length + result.carried.length <= CAPS.total)
})

test('first window is by date or session symbol, later windows by first seen', () => {
  const documents = [
    doc({ date: '2026-11-20' }),
    doc({ date: '2026-06-01' }),
    doc({ date: null, symbol: 'DT.COP31.i2f.2', standing: 'draft' }),
    doc({ date: null, symbol: 'DT.SB64.i4', standing: 'draft' }),
    doc({ standing: 'submission' }),
  ].map((item, index) => ({
    ...item,
    firstSeenAt: new Date(Date.UTC(2026, 11, index + 1)),
  }))
  const first = selectDocuments(documents, {
    windowStart: null,
    since: '2026-11-01',
  })
  assert.equal(first.length, 2)
  const later = selectDocuments(documents, {
    windowStart: new Date(Date.UTC(2026, 11, 2, 12)),
    since: '2026-11-01',
  })
  assert.deepEqual(
    later.map((item) => item.symbol),
    ['DT.COP31.i2f.2', 'DT.SB64.i4'],
  )
})

test('the MCP client sends the file token and refuses workspace and write tools', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'neg-mcp-'))
  const tokenFile = path.join(dir, 'token')
  writeFileSync(tokenFile, 'secret-token-value\n')
  const env = {
    NEGOTIATIONS_MCP_TOKEN_FILE: tokenFile,
    NEGOTIATIONS_MCP_URL: 'https://mcp.test/mcp',
  }
  assert.equal(readToken(env), 'secret-token-value')
  const requests = []
  const client = createNegotiationsMcpClient({
    env,
    fetchImpl: async (url, init) => {
      requests.push({ url, init })
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'text/event-stream' },
        text: async () =>
          `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result: { structuredContent: { items: [1] } } })}\n\n`,
      }
    },
  })
  assert.deepEqual(await client.callTool('list_documents', { track: 'ACE' }), {
    items: [1],
  })
  assert.equal(
    requests[0].init.headers.Authorization,
    'Bearer secret-token-value',
  )
  for (const name of [
    'get_workspace_context',
    'ingest_public_source',
    'record_used_citations',
  ]) {
    const error = await client.callTool(name, {}).catch((value) => value)
    assert.equal(error.code, 'tool_not_allowed')
  }
  assert.equal(requests.length, 1)

  const refused = createNegotiationsMcpClient({
    env,
    fetchImpl: async () => ({
      ok: false,
      status: 401,
      headers: { get: () => 'application/json' },
      text: async () => '{}',
    }),
  })
  const error = await refused.callTool('track_status').catch((value) => value)
  assert.equal(error.code, 'unauthorized')
  assert.doesNotMatch(error.message, /secret-token-value/)
})

test('the weekly hook is off unless enabled and a token is readable', async () => {
  assert.equal(
    (await runNegotiationDigestIfDue({ env: {} })).status,
    'disabled',
  )
  assert.equal(
    (
      await runNegotiationDigestIfDue({
        env: {
          NEGOTIATIONS_DIGEST_ENABLED: '1',
          NEGOTIATIONS_MCP_TOKEN_FILE: '/nonexistent/token',
        },
      })
    ).status,
    'disabled',
  )
})

function fakeMcp() {
  const adopted = {
    id: 'cp31-tech-decision',
    versionId: 'cp31-tech-decision-v1',
    title: 'Technology implementation programme',
    track: 'Technology',
    documentStatus: 'published-adopted-decision',
    publicationTime: '2026-11-25',
    documentSymbol: 'FCCC/CP/2026/10/Add.2',
    sourceUrl: 'https://unfccc.int/documents/tech-decision',
  }
  const draft = {
    id: 'cp31-l5',
    versionId: 'cp31-l5-v1',
    title: 'Draft decision on the Technology Mechanism',
    track: 'Technology',
    documentStatus: 'draft-decision',
    publicationTime: '2026-11-21',
    documentSymbol: 'FCCC/CP/2026/L.5',
    sourceUrl: 'https://unfccc.int/documents/l5',
  }
  const dt1 = {
    id: 'dt-cop31-tech-1',
    versionId: 'dt-cop31-tech-1-v1',
    title: 'Technology draft text',
    track: 'Technology',
    documentStatus: 'draft-text',
    publicationTime: null,
    documentSymbol: 'DT.COP31.i7.1',
    sourceUrl: 'https://docs.unfccc.int/dt1.pdf',
  }
  const dt2 = {
    ...dt1,
    id: 'dt-cop31-tech-2',
    versionId: 'dt-cop31-tech-2-v1',
    documentSymbol: 'DT.COP31.i7.2',
    sourceUrl: 'https://docs.unfccc.int/dt2.pdf',
  }
  const old = {
    ...adopted,
    id: 'cp30-old',
    versionId: 'cp30-old-v1',
    publicationTime: '2026-03-30',
  }
  const privateDoc = {
    ...adopted,
    id: 'youngo-energy-nfm-test',
    versionId: 'youngo-energy-nfm-test-v1',
    title: 'Energy WG notes',
  }
  const submission = {
    ...adopted,
    id: 'sub-1',
    versionId: 'sub-1-v1',
    documentStatus: 'party-submission',
  }
  const calls = []
  return {
    calls,
    get count() {
      return calls.length
    },
    async callTool(name, args) {
      calls.push({ name, args })
      if (name === 'list_documents')
        return args.track === 'Technology'
          ? {
              items: [adopted, draft, dt1, dt2, old, privateDoc, submission],
              nextOffset: null,
            }
          : { items: [], nextOffset: null }
      if (name === 'list_text_lineage')
        return args.track === 'Technology'
          ? {
              chains: [
                {
                  id: 'dt-cop31-tech',
                  title: 'Technology draft text',
                  members: [
                    {
                      documentId: dt1.id,
                      versionId: dt1.versionId,
                      symbol: dt1.documentSymbol,
                      documentStatus: 'draft-text',
                      label: 'Draft text v1',
                      dated: '2026-11-17T11:21',
                      sourceUrl: dt1.sourceUrl,
                    },
                    {
                      documentId: dt2.id,
                      versionId: dt2.versionId,
                      symbol: dt2.documentSymbol,
                      documentStatus: 'draft-text',
                      label: 'Draft text v2',
                      dated: '2026-11-19T17:08',
                      sourceUrl: dt2.sourceUrl,
                    },
                  ],
                },
              ],
              nextOffset: null,
            }
          : { chains: [], nextOffset: null }
      if (name === 'compare_draft_versions')
        return { summary: { changed: 2, added: 1, removed: 0 } }
      if (name === 'list_youth_mentions')
        return args.track === 'Technology' &&
          args.standing === 'adopted-operative'
          ? {
              items: [
                {
                  documentId: adopted.id,
                  versionId: adopted.versionId,
                  symbol: adopted.documentSymbol,
                  topic: 'youth',
                  term: 'youth',
                  text: 'youth',
                  page: 2,
                  role: 'operative',
                  standing: 'adopted-operative',
                  unit: { kind: 'paragraph', number: '7' },
                  context: {
                    before: 'Encourages Parties to engage ',
                    match: 'youth',
                    after: ' in technology needs assessments',
                  },
                  sourceUrl: adopted.sourceUrl,
                },
                {
                  documentId: privateDoc.id,
                  versionId: privateDoc.versionId,
                  topic: 'youth',
                  text: 'youth',
                  standing: 'adopted-operative',
                },
              ],
              nextOffset: null,
            }
          : { items: [], nextOffset: null }
      if (name === 'search_publisher_signals')
        return {
          items: [
            {
              publisher: 'Carbon Brief',
              title: 'Technology transfer gets a new programme',
              url: 'https://www.carbonbrief.org/tech',
              published: '2026-11-24T09:00:00Z',
            },
          ],
          sources: [
            { publisher: 'Carbon Brief', status: 'ok' },
            { publisher: 'IPCC', status: 'ok' },
            { publisher: 'IISD', status: 'empty' },
            { publisher: 'ENB', status: 'blocked' },
          ],
        }
      throw new Error(`unexpected tool ${name}`)
    },
  }
}

test(
  'digest candidates wait for review, notify in-app and publish only on apply',
  { skip: databaseUrl ? false : 'TEST_DATABASE_URL is not set' },
  async () => {
    execFileSync(process.execPath, ['scripts/database/migrate.js'], {
      cwd: new URL('..', import.meta.url),
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'pipe',
    })
    process.env.DATABASE_URL = databaseUrl
    const { getPool } = await import('../server/lib/db.js')
    const { runNegotiationDigest, DIGEST_SERVICE } =
      await import('../server/lib/negotiationDigest.js')
    const { applyCandidate, getBriefing, listCandidates, reviewCandidate } =
      await import('../server/lib/collectiveBrain.js')
    const pool = getPool()
    const contactId = randomUUID()
    const leadId = randomUUID()
    const adminId = randomUUID()
    const memberId = randomUUID()
    const ids = [contactId, leadId, adminId, memberId]
    const insertAccount = (id, role) =>
      pool.query(
        `INSERT INTO hub_accounts(
           id, email, password_hash, password_salt, name, entity_type,
           membership_track, country, membership_policy_version, role,
           member_status, hub_access_status, membership_status,
           constituency_work_status, course_passed_at, email_verified_at
         ) VALUES (
           $1, $2, 'hash', 'salt', 'Test', 'individual', 'constituency_work',
           'Kenya', 'test', $3, 'verified', 'active', 'active',
           'active', now(), now()
         )`,
        [id, `${id}@example.org`, role],
      )
    const cleanup = async () => {
      await pool.query(
        `DELETE FROM member_notifications WHERE account_id = ANY($1::uuid[])`,
        [ids],
      )
      await pool.query(
        `UPDATE collective_candidates
            SET base_version_id = NULL, applied_briefing_id = NULL
          WHERE wg_slug = 'technology'`,
      )
      await pool.query(
        `DELETE FROM collective_briefings WHERE wg_slug = 'technology'`,
      )
      await pool.query(
        `DELETE FROM collective_candidates WHERE wg_slug = 'technology'`,
      )
      await pool.query(
        `DELETE FROM collective_sources WHERE service_name = $1`,
        [DIGEST_SERVICE],
      )
      await pool.query('DELETE FROM negotiation_digest_documents')
      await pool.query('DELETE FROM negotiation_digest_runs')
      await pool.query(
        'DELETE FROM governance_audit WHERE actor_id = ANY($1::uuid[])',
        [ids],
      )
      await pool.query(
        'DELETE FROM account_assignments WHERE account_id = ANY($1::uuid[])',
        [ids],
      )
      await pool.query('DELETE FROM hub_accounts WHERE id = ANY($1::uuid[])', [
        ids,
      ])
    }
    try {
      await cleanup()
      await insertAccount(contactId, 'wg_contact')
      await insertAccount(leadId, 'wg_contact')
      await insertAccount(adminId, 'admin')
      await insertAccount(memberId, 'member')
      await pool.query(
        `INSERT INTO account_assignments(account_id, scope_type, scope_id, role, status)
         VALUES ($1, 'working_group', 'technology', 'contact', 'active'),
                ($2, 'working_group', 'technology', 'lead', 'active')`,
        [contactId, leadId],
      )
      const seeded = await pool.query(
        `SELECT t.slug, w.working_group_slug
           FROM negotiation_tracks t
           JOIN negotiation_track_working_groups w ON w.track_id = t.id
          WHERE cardinality(t.source_tracks) > 0
          ORDER BY 1`,
      )
      assert.deepEqual(
        seeded.rows.map((row) => row.working_group_slug).sort(),
        [
          'ace',
          'adaptation',
          'agriculture',
          'finance',
          'just-transition',
          'technology',
        ],
      )

      const mcp = fakeMcp()
      const env = { NEGOTIATIONS_DIGEST_SINCE: '2026-11-01' }
      const now = new Date('2026-12-07T17:00:00Z')
      const first = await runNegotiationDigest({ mcp, env, now })
      assert.equal(first.status, 'succeeded')
      const tech = first.summary.groups.technology
      assert.equal(tech.result, 'proposed')
      assert.equal(tech.notified, 2)
      assert.equal(first.summary.groups.ace.result, 'nothing_new')
      assert.equal(tech.counts.adopted, 1)
      assert.equal(tech.counts.draft, 1)
      assert.equal(tech.counts.lineage, 1)
      assert.equal(tech.counts.youth, 1)
      assert.equal(tech.counts.news, 1)
      assert.ok(
        !mcp.calls.some((call) =>
          ['get_workspace_context', 'ingest_public_source'].includes(call.name),
        ),
      )

      const candidate = await pool.query(
        `SELECT state, proposer_account_id, proposer_service, payload
           FROM collective_candidates WHERE id = $1`,
        [tech.candidateId],
      )
      assert.equal(candidate.rows[0].state, 'proposed')
      assert.equal(candidate.rows[0].proposer_account_id, null)
      assert.equal(candidate.rows[0].proposer_service, DIGEST_SERVICE)
      const payloadText = JSON.stringify(candidate.rows[0].payload)
      assert.doesNotMatch(payloadText, /youngo-energy|Energy WG notes/i)
      assert.doesNotMatch(payloadText, /cp30-old|2026-03-30/)
      const cached = await pool.query(
        `SELECT version_id FROM negotiation_digest_documents
          WHERE version_id LIKE 'youngo-energy%'`,
      )
      assert.equal(cached.rowCount, 0)

      // Nothing reaches members before review.
      const briefings = await pool.query(
        `SELECT 1 FROM collective_briefings WHERE wg_slug = 'technology'`,
      )
      assert.equal(briefings.rowCount, 0)
      const memberView = await getBriefing({
        wgSlug: 'technology',
        accountId: memberId,
      })
      assert.equal(memberView.claims.length, 0)
      assert.equal(memberView.canReview, false)
      const queueByMember = await listCandidates({
        wgSlug: 'technology',
        accountId: memberId,
      }).catch((error) => error)
      assert.equal(queueByMember.status, 403)

      const notes = await pool.query(
        `SELECT account_id, category, action_url FROM member_notifications
          WHERE account_id = ANY($1::uuid[])`,
        [ids],
      )
      assert.equal(notes.rowCount, 2)
      for (const note of notes.rows) {
        assert.equal(note.category, 'action_point')
        assert.equal(note.action_url, '/workspace/technology')
      }
      const mail = await pool.query(
        `SELECT 1 FROM notification_outbox WHERE account_id = ANY($1::uuid[])`,
        [ids],
      )
      assert.equal(mail.rowCount, 0)
      const push = await pool.query(
        `SELECT 1 FROM push_outbox WHERE account_id = ANY($1::uuid[])`,
        [ids],
      )
      assert.equal(push.rowCount, 0)

      // A rerun with the same material does not duplicate or re-notify.
      const again = await runNegotiationDigest({ mcp: fakeMcp(), env, now })
      assert.equal(again.summary.groups.technology.result, 'unchanged')
      const notesAgain = await pool.query(
        `SELECT 1 FROM member_notifications WHERE account_id = ANY($1::uuid[])`,
        [ids],
      )
      assert.equal(notesAgain.rowCount, 2)

      // Admins see and may review the queue; contacts too.
      const adminQueue = await listCandidates({
        wgSlug: 'technology',
        accountId: adminId,
      })
      assert.equal(adminQueue.candidates[0].proposedBy, 'service')
      assert.equal(adminQueue.candidates[0].canReview, true)
      const drafts = adminQueue.candidates[0].claims.filter((claim) =>
        /Draft – not adopted/.test(claim.caveat),
      )
      assert.ok(drafts.length >= 1)

      await reviewCandidate({
        candidateId: tech.candidateId,
        reviewerAccountId: contactId,
        decision: 'accept',
      })
      const applied = await applyCandidate({
        candidateId: tech.candidateId,
        actorAccountId: leadId,
      })
      assert.equal(applied.versionNumber, 1)
      const published = await getBriefing({
        wgSlug: 'technology',
        accountId: memberId,
      })
      assert.ok(published.claims.length >= 4)
      assert.ok(
        published.claims.every(
          (claim) => claim.citation?.excerpt === claim.text,
        ),
      )

      // After apply, the next window starts from the applied digest.
      const later = await runNegotiationDigest({
        mcp: fakeMcp(),
        env,
        now: new Date('2026-12-14T17:00:00Z'),
      })
      assert.equal(later.summary.groups.technology.result, 'nothing_new')
    } finally {
      await cleanup()
    }
  },
)
