import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  tidyExcerpt,
  validateBriefingSubmission,
} from '../server/lib/briefing/submissionSchema.js'
import { NEGOTIATION_WG_TRACKS } from '../server/lib/briefing/tracks.js'
import {
  buildResearchPack,
  readTavilyKey,
} from '../server/lib/briefing/researchPack.js'

const databaseUrl = process.env.TEST_DATABASE_URL

export function validSubmission(overrides = {}) {
  return {
    wgSlug: 'adaptation',
    period: '2026-11-01/2026-12-26',
    sections: {
      introduction: [
        {
          text: 'Adaptation is about coping with climate impacts that are already happening.',
          cites: [1],
        },
      ],
      last_session: [
        {
          text: 'At COP31, Parties adopted a decision on the global goal on adaptation.',
          cites: [2],
        },
      ],
      next_session: [
        {
          text: 'At SB66 in Bonn, the national adaptation plans item resumes.',
          cites: [2, 3],
        },
      ],
      wg_actions: [
        {
          title: 'Push for young experts in the indicators task force',
          detail: 'Nominations close on 28 February 2027.',
          due: '2027-02-28',
          cites: [2],
        },
        {
          title: 'Keep adaptation finance on the agenda',
          detail: 'Coordinate with the Finance working group.',
          due: null,
          cites: [3],
        },
      ],
    },
    sources: [
      {
        n: 1,
        title: 'Decision 12/CMA.7',
        url: 'https://unfccc.int/a',
        type: 'official_unfccc',
      },
      {
        n: 2,
        title: 'Global goal on adaptation decision adopted at COP31',
        url: 'https://docs.unfccc.int/b',
        type: 'mcp',
      },
      {
        n: 3,
        title: 'Carbon Brief, COP31 outcomes',
        url: 'https://www.carbonbrief.org/c',
        type: 'analysis',
      },
    ],
    ...overrides,
  }
}

const paths = (result) => result.errors.map((e) => e.path)

test('every working group with a negotiation track is eligible', () => {
  assert.deepEqual(NEGOTIATION_WG_TRACKS.map((t) => t.wgSlug).sort(), [
    'ace',
    'adaptation',
    'agriculture',
    'finance',
    'just-transition',
    'mitigation',
    'technology',
  ])
  for (const t of NEGOTIATION_WG_TRACKS) assert.ok(t.agendaItems.length)
})

test('a valid agent briefing is accepted and stored in the review format', () => {
  const result = validateBriefingSubmission(validSubmission())
  assert.equal(result.ok, true, JSON.stringify(result.errors))
  assert.equal(result.briefing.format, 'wg-negotiation-briefing-v2')
  assert.deepEqual(
    result.briefing.sections.map((s) => s.id),
    ['introduction', 'last_session', 'next_session', 'wg_actions'],
  )
  const actions = result.briefing.sections[3].actions
  assert.equal(actions[0].dueLabel, '28 February 2027')
  assert.equal(actions[1].dueLabel, 'No fixed deadline')
  assert.equal(
    result.briefing.sources[2].typeLabel,
    'analysis, not UNFCCC text',
  )
})

test('bad submissions are rejected with clear errors', () => {
  const missingSection = validSubmission()
  delete missingSection.sections.next_session
  assert.ok(
    paths(validateBriefingSubmission(missingSection)).includes(
      'sections.next_session',
    ),
  )

  const noCite = validSubmission()
  noCite.sections.introduction[0].cites = []
  assert.ok(
    paths(validateBriefingSubmission(noCite)).includes(
      'sections.introduction[0].cites',
    ),
  )

  const badCite = validSubmission()
  badCite.sections.wg_actions[0].cites = [9]
  assert.ok(
    paths(validateBriefingSubmission(badCite)).includes(
      'sections.wg_actions[0].cites',
    ),
  )

  const noDue = validSubmission()
  delete noDue.sections.wg_actions[0].due
  assert.ok(
    paths(validateBriefingSubmission(noDue)).includes(
      'sections.wg_actions[0].due',
    ),
  )

  const url = validSubmission()
  url.sections.last_session[0].text =
    'See https://unfccc.int/documents/1 for details.'
  assert.ok(
    paths(validateBriefingSubmission(url)).includes(
      'sections.last_session[0].text',
    ),
  )

  const code = validSubmission()
  code.sections.last_session[0].text =
    'Youth mention in DT.SBI65.i15.2, paragraph 5.'
  assert.ok(
    paths(validateBriefingSubmission(code)).includes(
      'sections.last_session[0].text',
    ),
  )

  const type = validSubmission()
  type.sources[0].type = 'blog'
  assert.ok(paths(validateBriefingSubmission(type)).includes('sources[0].type'))

  const gap = validSubmission()
  gap.sources[2].n = 4
  assert.ok(paths(validateBriefingSubmission(gap)).includes('sources'))

  const wg = validSubmission({ wgSlug: 'oceans' })
  assert.ok(paths(validateBriefingSubmission(wg)).includes('wgSlug'))

  const period = validSubmission({ period: 'November 2026' })
  assert.ok(paths(validateBriefingSubmission(period)).includes('period'))
})

test('source excerpts never stop in the middle of a word', () => {
  assert.equal(
    tidyExcerpt(
      '…rights, the right to a clean environment, Recognizing that just t…',
    ),
    '…rights, the right to a clean environment, Recognizing that just…',
  )
  assert.equal(tidyExcerpt('human rights…'), '…human rights…')
  assert.equal(tidyExcerpt('we ask Parties to…'), '…we ask Parties to…')
  const sub = validSubmission()
  sub.sources[0].excerpt = 'Recognizing that just t…'
  const result = validateBriefingSubmission(sub)
  assert.equal(result.ok, true, JSON.stringify(result.errors))
  assert.equal(result.briefing.sources[0].excerpt, 'Recognizing that just…')
})

test('research pack logs failed sources and keeps going', async () => {
  const fetchImpl = async (url) => {
    const u = String(url)
    if (u.includes('carbonbrief.org/feed'))
      return {
        ok: true,
        status: 200,
        text: async () =>
          '<rss><channel><item><title>COP31 adaptation outcomes explained</title><link>https://www.carbonbrief.org/x</link><pubDate>Tue, 24 Nov 2026 10:00:00 GMT</pubDate></item></channel></rss>',
      }
    if (u.includes('news.google.com'))
      return {
        ok: true,
        status: 200,
        text: async () =>
          '<rss><item><title>Adaptation talks look ahead to SB66</title><link>https://news.google.com/a</link><pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate></item></rss>',
      }
    if (u.includes('api.tavily.com'))
      return {
        ok: true,
        status: 200,
        text: async () => '',
        json: async () => ({
          results: [
            {
              title: 'Tavily hit',
              url: 'https://example.org/t',
              content: 'Adaptation',
            },
          ],
        }),
      }
    return { ok: false, status: 403, text: async () => 'Just a moment...' }
  }
  const mcp = {
    callTool: async (name) => {
      if (name === 'list_documents')
        return {
          items: [
            {
              title: 'Global goal on adaptation',
              documentSymbol: 'FCCC/PA/CMA/2026/L.18',
              publicationTime: '2026-11-21',
              sourceUrl: 'https://docs.unfccc.int/l18',
            },
          ],
        }
      return { items: [] }
    },
  }
  const pack = await buildResearchPack({
    wgSlug: 'adaptation',
    env: { TAVILY_API_KEY: 'test-key' },
    fetchImpl,
    mcp,
  })
  assert.equal(pack.official.documents.length, 1)
  assert.ok(
    pack.publishers.find((p) => p.id === 'carbon-brief').items.length >= 1,
  )
  assert.ok(pack.publishers.find((p) => p.id === 'enb').items.length >= 1)
  assert.ok(pack.log.some((l) => l.status === 'blocked_or_error'))
  assert.equal(pack.webSearch.length, 1)
  assert.ok(pack.news.length >= 1)
  await assert.rejects(
    buildResearchPack({ wgSlug: 'oceans', web: false, mcp }),
    {
      code: 'unknown_group',
    },
  )
})

test('Tavily key file can be a bare key or an env file', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const path = await import('node:path')
  const dir = mkdtempSync(path.join(tmpdir(), 'tavily-'))
  writeFileSync(path.join(dir, 'env'), 'TAVILY_API_KEY="abc123"\n')
  writeFileSync(path.join(dir, 'bare'), 'xyz789\n')
  assert.equal(
    await readTavilyKey({ TAVILY_API_KEY_FILE: path.join(dir, 'env') }),
    'abc123',
  )
  assert.equal(
    await readTavilyKey({ TAVILY_API_KEY_FILE: path.join(dir, 'bare') }),
    'xyz789',
  )
  assert.equal(await readTavilyKey({}), '')
})

test(
  'a resubmission that only changes outcome chips or action owners is not a duplicate',
  { skip: databaseUrl ? false : 'TEST_DATABASE_URL is not set' },
  async () => {
    execFileSync(process.execPath, ['scripts/database/migrate.js'], {
      cwd: new URL('..', import.meta.url),
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'pipe',
    })
    process.env.DATABASE_URL = databaseUrl
    const { getPool } = await import('../server/lib/db.js')
    const { issueBriefingToken } =
      await import('../server/lib/briefingAgentTokens.js')
    const { submitAgentBriefing } =
      await import('../server/lib/briefing/agentSubmit.js')
    const pool = getPool()
    const wg = 'agriculture'
    const cleanup = async () => {
      await pool.query(`DELETE FROM collective_candidates WHERE wg_slug = $1`, [
        wg,
      ])
      await pool.query(
        `DELETE FROM collective_sources WHERE wg_slug = $1 AND service_name = 'wg-briefing-agent'`,
        [wg],
      )
      await pool.query(
        `DELETE FROM briefing_agent_tokens WHERE agent_name = 'test-chips'`,
      )
    }
    try {
      await cleanup()
      const issued = await issueBriefingToken({ agentName: 'test-chips' })
      const token = { agent_name: 'test-chips', id: issued.token.id }

      const base = validSubmission({ wgSlug: wg })
      const first = await submitAgentBriefing({ submission: base, token })
      assert.equal(first.duplicate, false)

      const same = await submitAgentBriefing({
        submission: validSubmission({ wgSlug: wg }),
        token,
      })
      assert.equal(same.duplicate, true)
      assert.equal(same.candidateId, first.candidateId)

      const withChips = validSubmission({ wgSlug: wg })
      withChips.outcomes = [
        { label: 'Joint work conclusions', status: 'adopted', cites: [1] },
      ]
      const second = await submitAgentBriefing({
        submission: withChips,
        token,
      })
      assert.equal(second.duplicate, false)
      assert.deepEqual(second.superseded, [first.candidateId])
      const stored = await pool.query(
        `SELECT payload->'briefing'->'outcomes' AS outcomes FROM collective_candidates WHERE id = $1`,
        [second.candidateId],
      )
      assert.equal(stored.rows[0].outcomes.length, 1)

      const withOwner = validSubmission({ wgSlug: wg })
      withOwner.outcomes = withChips.outcomes
      withOwner.sections.wg_actions[0].owner = 'WG contact points'
      const third = await submitAgentBriefing({ submission: withOwner, token })
      assert.equal(third.duplicate, false)
      assert.deepEqual(third.superseded, [second.candidateId])

      const old = await pool.query(
        'SELECT state FROM collective_candidates WHERE id = $1',
        [first.candidateId],
      )
      assert.equal(old.rows[0].state, 'stale')
    } finally {
      await cleanup()
    }
  },
)

test('mitigation is a briefing track and leaves Article 6 with finance', () => {
  const mitigation = NEGOTIATION_WG_TRACKS.find(
    (t) => t.wgSlug === 'mitigation',
  )
  assert.ok(mitigation)
  assert.ok(mitigation.agendaItems.some((i) => /mitigation ambition/i.test(i)))
  assert.ok(mitigation.agendaItems.some((i) => /Article 4/.test(i)))
  assert.ok(mitigation.agendaItems.some((i) => /response measures/i.test(i)))
  assert.ok(!mitigation.agendaItems.some((i) => /Article 6/.test(i)))
  const finance = NEGOTIATION_WG_TRACKS.find((t) => t.wgSlug === 'finance')
  assert.ok(finance.agendaItems.some((i) => /Article 6/.test(i)))
  const result = validateBriefingSubmission(
    validSubmission({ wgSlug: 'mitigation' }),
  )
  assert.equal(result.ok, true, JSON.stringify(result.errors))
})

test(
  'agent tokens submit briefings for review, dedupe, supersede and stop when revoked',
  { skip: databaseUrl ? false : 'TEST_DATABASE_URL is not set' },
  async () => {
    execFileSync(process.execPath, ['scripts/database/migrate.js'], {
      cwd: new URL('..', import.meta.url),
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'pipe',
    })
    process.env.DATABASE_URL = databaseUrl
    const { getPool } = await import('../server/lib/db.js')
    const {
      issueBriefingToken,
      revokeBriefingTokens,
      authenticateBriefingToken,
    } = await import('../server/lib/briefingAgentTokens.js')
    const { submitAgentBriefing, agentSubmissionStatus } =
      await import('../server/lib/briefing/agentSubmit.js')
    const pool = getPool()
    // Own working group so parallel test files on adaptation do not collide.
    const wg = 'technology'
    const cleanup = async () => {
      await pool.query(`DELETE FROM collective_candidates WHERE wg_slug = $1`, [
        wg,
      ])
      await pool.query(
        `DELETE FROM collective_sources WHERE wg_slug = $1 AND service_name = 'wg-briefing-agent'`,
        [wg],
      )
      await pool.query(
        `DELETE FROM briefing_agent_tokens WHERE agent_name LIKE 'test-%'`,
      )
    }
    try {
      await cleanup()
      const issued = await issueBriefingToken({ agentName: 'test-agent' })
      assert.match(issued.secret, /^yhb_/)
      const stored = await pool.query(
        'SELECT token_hash FROM briefing_agent_tokens WHERE id = $1',
        [issued.token.id],
      )
      assert.notEqual(stored.rows[0].token_hash, issued.secret)
      let token = await authenticateBriefingToken(
        issued.secret,
        'briefing:submit',
      )
      assert.equal(token.agent_name, 'test-agent')
      assert.equal(
        await authenticateBriefingToken('yhb_wrong', 'briefing:submit'),
        null,
      )

      const first = await submitAgentBriefing({
        submission: validSubmission({ wgSlug: wg }),
        token,
      })
      assert.equal(first.state, 'proposed')
      assert.equal(first.notified, 0)
      const row = await pool.query(
        'SELECT submitted_by_agent, proposer_service, payload FROM collective_candidates WHERE id = $1',
        [first.candidateId],
      )
      assert.equal(row.rows[0].submitted_by_agent, 'test-agent')
      assert.equal(row.rows[0].payload.format, 'wg-negotiation-briefing-v2')

      const again = await submitAgentBriefing({
        submission: validSubmission({ wgSlug: wg }),
        token,
      })
      assert.equal(again.duplicate, true)
      assert.equal(again.candidateId, first.candidateId)

      const changed = validSubmission({ wgSlug: wg })
      changed.sections.introduction[0].text =
        'Adaptation, explained for newcomers in a second version.'
      const second = await submitAgentBriefing({ submission: changed, token })
      assert.deepEqual(second.superseded, [first.candidateId])
      const old = await pool.query(
        'SELECT state, superseded_by FROM collective_candidates WHERE id = $1',
        [first.candidateId],
      )
      assert.equal(old.rows[0].state, 'stale')
      assert.equal(old.rows[0].superseded_by, second.candidateId)

      // A reviewer edit protects the pending proposal.
      await pool.query(
        'UPDATE collective_candidates SET draft_revision = 1 WHERE id = $1',
        [second.candidateId],
      )
      const third = validSubmission({ wgSlug: wg })
      third.sections.introduction[0].text =
        'A third version that must not replace reviewer edits.'
      await assert.rejects(submitAgentBriefing({ submission: third, token }), {
        code: 'edited_draft_pending',
      })

      const status = await agentSubmissionStatus({
        candidateId: second.candidateId,
        token,
      })
      assert.equal(status.submittedBy, 'test-agent')
      assert.equal(status.reviewerEdited, true)

      const limited = await issueBriefingToken({
        agentName: 'test-limited',
        wgSlugs: ['finance'],
      })
      const limitedToken = await authenticateBriefingToken(
        limited.secret,
        'briefing:submit',
      )
      await assert.rejects(
        submitAgentBriefing({
          submission: validSubmission({ wgSlug: wg }),
          token: limitedToken,
        }),
        { code: 'wg_not_allowed' },
      )

      const notes = await pool.query(
        `SELECT count(*)::int AS n FROM member_notifications WHERE created_at > now() - interval '1 minute'`,
      )
      assert.equal(typeof notes.rows[0].n, 'number')

      // After a reviewer rejects a proposal, the same text can be submitted again.
      await pool.query(
        `UPDATE collective_candidates SET state = 'rejected' WHERE wg_slug = $1 AND state = 'proposed'`,
        [wg],
      )
      const resubmitted = await submitAgentBriefing({
        submission: changed,
        token,
      })
      assert.equal(resubmitted.state, 'proposed')
      assert.equal(resubmitted.duplicate, false)
      assert.notEqual(resubmitted.candidateId, second.candidateId)

      await revokeBriefingTokens({ agentName: 'test-agent', reason: 'test' })
      token = await authenticateBriefingToken(issued.secret, 'briefing:submit')
      assert.equal(token, null)
    } finally {
      await cleanup()
      await pool.end()
    }
  },
)
