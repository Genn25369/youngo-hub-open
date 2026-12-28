import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  SECTION_IDS,
  cleanLegalText,
  composeBriefing,
  plainDocumentLabel,
  stripUrls,
  trimQuote,
} from '../server/lib/briefing/compose.js'
import { PROFILES, profileFor } from '../server/lib/briefing/profiles.js'
import {
  htmlToText,
  parseRss,
  researchTrack,
} from '../server/lib/briefing/webResearch.js'
import {
  changedSections,
  normalizeEditedBriefing,
} from '../server/lib/briefingEdits.js'

const databaseUrl = process.env.TEST_DATABASE_URL

const youth = [
  {
    topic: 'children',
    symbol: 'DT.SBI65.i15.2',
    title: 'Draft text on adaptation (DT.SBI65.i15.2)',
    versionId: 'y1',
    quote:
      'ate action and fully transparent processes 9 and emphasizes the importance of the meaningful participation of children and youth',
    clippedBefore: true,
    clippedAfter: true,
    standing: 'draft',
    url: 'https://docs.unfccc.int/y1.pdf',
  },
]

function sample(wgSlug) {
  return composeBriefing({
    profile: profileFor(wgSlug),
    evidence: {
      youth,
      news: [
        {
          title:
            'Adaptation finance talks stall at COP31 - Carbon Brief https://example.org/x',
          publisher: 'Carbon Brief',
          url: 'https://www.carbonbrief.org/a',
          published: '2026-12-01',
        },
      ],
    },
    now: new Date('2026-12-26T12:00:00Z'),
  })
}

test('briefings use the four newcomer sections with valid citations', () => {
  for (const wgSlug of ['adaptation', 'just-transition']) {
    const briefing = sample(wgSlug)
    assert.equal(briefing.format, 'wg-negotiation-briefing-v2')
    assert.deepEqual(
      briefing.sections.map((s) => s.id),
      [...SECTION_IDS],
    )
    const numbers = new Set(briefing.sources.map((s) => s.n))
    for (const section of briefing.sections) {
      for (const p of section.paragraphs || [])
        for (const n of p.cites)
          assert.ok(numbers.has(n), `${wgSlug} cite ${n}`)
      for (const a of section.actions || []) {
        assert.ok(a.title && a.detail && a.dueLabel)
        for (const n of a.cites) assert.ok(numbers.has(n))
      }
    }
    const actions = briefing.sections.find((s) => s.id === 'wg_actions')
    assert.ok(actions.actions.length >= 3)
  }
})

test('prose has no raw URLs and no internal draft-text codes', () => {
  for (const wgSlug of ['adaptation', 'just-transition']) {
    const briefing = sample(wgSlug)
    const prose = briefing.sections
      .flatMap((s) => [
        ...(s.paragraphs || []).map((p) => p.text),
        ...(s.actions || []).flatMap((a) => [a.title, a.detail]),
      ])
      .join('\n')
    assert.doesNotMatch(prose, /https?:\/\/|www\./)
    assert.doesNotMatch(prose, /\bDT\.[A-Z]+\d/)
    assert.doesNotMatch(prose, /paragraphs changed|Text evolution/i)
    for (const source of briefing.sources)
      assert.doesNotMatch(source.label, /\bDT\.[A-Z]+\d/)
  }
})

test('quotes are trimmed at word boundaries, never mid-word', () => {
  const q = trimQuote(
    'ate action and fully transparent processes 9 and emphasizes participation',
    60,
    { clippedBefore: true, clippedAfter: true },
  )
  assert.doesNotMatch(q, /^…?ate\b/)
  assert.doesNotMatch(q, /^…(and|or)\b/)
  assert.match(q, /…$/)
  const body = q.replace(/^…/, '').replace(/…$/, '')
  assert.ok(
    'ate action and fully transparent processes 9 and emphasizes participation'.includes(
      body.split(' ').slice(0, 3).join(' '),
    ),
  )
  assert.equal(trimQuote('Short clean sentence.', 100), 'Short clean sentence.')
  assert.equal(stripUrls('See https://unfccc.int/x now'), 'See now')
  assert.equal(
    cleanLegalText('decision -making (j) processes 9 and more'),
    'decision-making processes and more',
  )
  assert.equal(
    plainDocumentLabel(youth[0], false, false),
    'Draft text on adaptation (draft negotiating text from the session)',
  )
})

test('web research parses pages and RSS and records blocked sources', async () => {
  assert.equal(
    htmlToText('<p>Hello&nbsp;<b>world</b></p><script>x()</script>'),
    'Hello world',
  )
  const rss = parseRss(
    '<rss><channel><item><title><![CDATA[Adaptation finance &amp; COP31]]></title><link>https://example.org/n</link><pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate><source url="x">Carbon Brief</source></item></channel></rss>',
  )
  assert.equal(rss.length, 1)
  assert.equal(rss[0].title, 'Adaptation finance & COP31')
  assert.equal(rss[0].publisher, 'Carbon Brief')

  const fetchImpl = async (url) => {
    if (String(url).includes('carbonbrief'))
      return {
        ok: true,
        status: 200,
        text: async () =>
          '<html><title>Outcomes</title><p>Parties at COP31 agreed that adaptation finance should be scaled up, although no figure was agreed by the end.</p></html>',
      }
    if (String(url).includes('news.google.com'))
      return {
        ok: true,
        status: 200,
        text: async () =>
          '<rss><item><title>Adaptation talks resume before SB66</title><link>https://example.org/a</link><pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate></item><item><title>Old adaptation story</title><link>https://example.org/b</link><pubDate>Mon, 01 Jun 2026 10:00:00 GMT</pubDate></item></rss>',
      }
    return { ok: false, status: 403, text: async () => 'Forbidden' }
  }
  const result = await researchTrack({
    profile: PROFILES.adaptation,
    env: {},
    fetchImpl,
    since: '2026-11-20',
  })
  assert.equal(result.pages.length, 1)
  assert.ok(result.pages[0].excerpts.length >= 1)
  assert.deepEqual(
    result.news.map((n) => n.title),
    ['Adaptation talks resume before SB66'],
  )
  assert.equal(
    result.log.find((l) => l.source.includes('enb.iisd.org')).status,
    'blocked_or_error',
  )
  assert.equal(
    result.log.find((l) => l.source === 'Tavily search').status,
    'not_configured',
  )
})

test('edited briefings keep the sources and reject bad input', () => {
  const original = sample('adaptation')
  const edited = structuredClone(original)
  edited.sections[0].paragraphs[0].text = 'Edited introduction for newcomers.'
  edited.sections[0].paragraphs[0].cites = [1, 999]
  edited.sources = []
  const normalized = normalizeEditedBriefing(original, edited)
  assert.equal(
    normalized.sections[0].paragraphs[0].text,
    'Edited introduction for newcomers.',
  )
  assert.deepEqual(normalized.sections[0].paragraphs[0].cites, [1])
  assert.deepEqual(normalized.sources, original.sources)
  assert.deepEqual(changedSections(original, normalized), ['introduction'])

  const missing = structuredClone(original)
  missing.sections = missing.sections.filter((s) => s.id !== 'next_session')
  assert.throws(() => normalizeEditedBriefing(original, missing), {
    code: 'invalid_edit',
  })
  const emailed = structuredClone(original)
  emailed.sections[1].paragraphs[0].text = 'Write to someone@example.org'
  assert.throws(() => normalizeEditedBriefing(original, emailed), {
    code: 'personal_data',
  })
})

test(
  'reviewers edit a proposed briefing section by section before it is published',
  { skip: databaseUrl ? false : 'TEST_DATABASE_URL is not set' },
  async () => {
    execFileSync(process.execPath, ['scripts/database/migrate.js'], {
      cwd: new URL('..', import.meta.url),
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'pipe',
    })
    process.env.DATABASE_URL = databaseUrl
    const { getPool } = await import('../server/lib/db.js')
    const { applyCandidate, getBriefing, listCandidates, reviewCandidate } =
      await import('../server/lib/collectiveBrain.js')
    const { proposeBriefing } =
      await import('../server/lib/briefing/generate.js')
    const { getBriefingDraft, resetBriefingDraft, saveBriefingDraft } =
      await import('../server/lib/briefingEdits.js')
    const pool = getPool()
    const wg = 'adaptation'
    const contactId = randomUUID()
    const leadId = randomUUID()
    const otherId = randomUUID()
    const ids = [contactId, leadId, otherId]
    const insertAccount = (id, name) =>
      pool.query(
        `INSERT INTO hub_accounts(
           id, email, password_hash, password_salt, name, entity_type,
           membership_track, country, membership_policy_version, role,
           member_status, hub_access_status, membership_status,
           constituency_work_status, course_passed_at, email_verified_at
         ) VALUES (
           $1, $2, 'hash', 'salt', $3, 'individual', 'constituency_work',
           'Kenya', 'test', 'wg_contact', 'verified', 'active', 'active',
           'active', now(), now()
         )`,
        [id, `${id}@example.org`, name],
      )
    const cleanup = async () => {
      await pool.query(
        `UPDATE collective_candidates
            SET base_version_id = NULL, applied_briefing_id = NULL
          WHERE wg_slug = $1`,
        [wg],
      )
      await pool.query(`DELETE FROM collective_briefings WHERE wg_slug = $1`, [
        wg,
      ])
      await pool.query(`DELETE FROM collective_candidates WHERE wg_slug = $1`, [
        wg,
      ])
      await pool.query(
        `DELETE FROM collective_sources WHERE wg_slug = $1 AND service_name IS NOT NULL`,
        [wg],
      )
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
      await insertAccount(contactId, 'Adaptation Contact')
      await insertAccount(leadId, 'Adaptation Lead')
      await insertAccount(otherId, 'Finance Contact')
      await pool.query(
        `INSERT INTO account_assignments(account_id, scope_type, scope_id, role, status)
         VALUES ($1, 'working_group', $4, 'contact', 'active'),
                ($2, 'working_group', $4, 'lead', 'active'),
                ($3, 'working_group', 'finance', 'contact', 'active')`,
        [...ids, wg],
      )

      const briefing = sample(wg)
      const proposal = await proposeBriefing({
        wgSlug: wg,
        briefing,
        period: 'Negotiations briefing test',
      })
      const candidateId = proposal.candidateId

      const queue = await listCandidates({ wgSlug: wg, accountId: contactId })
      const listed = (queue.candidates || queue.items || []).find(
        (c) => (c.id || c.candidateId) === candidateId,
      )
      assert.ok(listed, 'structured candidate is listed')
      assert.equal(listed.structured, true)
      assert.equal(listed.canEdit, true)
      assert.equal(listed.edited, false)

      const start = await getBriefingDraft({
        candidateId,
        actorAccountId: contactId,
      })
      assert.equal(start.revision, 0)
      assert.equal(start.canEdit, true)

      const outsider = await saveBriefingDraft({
        candidateId,
        actorAccountId: otherId,
        briefing,
      }).catch((e) => e)
      assert.equal(outsider.status, 403)

      const edited = structuredClone(briefing)
      edited.sections[0].paragraphs[0].text =
        'Adaptation, explained for someone new to the working group.'
      const actions = edited.sections.find((s) => s.id === 'wg_actions')
      actions.actions[0].title = 'Edited first action'
      const saved = await saveBriefingDraft({
        candidateId,
        actorAccountId: contactId,
        briefing: edited,
        expectedRevision: 0,
      })
      assert.equal(saved.revision, 1)
      assert.equal(saved.edited, true)
      assert.deepEqual(saved.briefing.sources, briefing.sources)
      assert.equal(saved.history[0].editorName, 'Adaptation Contact')
      assert.deepEqual(saved.history[0].changedSections.sort(), [
        'introduction',
        'wg_actions',
      ])

      const conflict = await saveBriefingDraft({
        candidateId,
        actorAccountId: leadId,
        briefing: edited,
        expectedRevision: 0,
      }).catch((e) => e)
      assert.equal(conflict.status, 409)
      assert.equal(conflict.code, 'edit_conflict')

      const stored = await pool.query(
        'SELECT payload, draft_edited_by FROM collective_candidates WHERE id = $1',
        [candidateId],
      )
      assert.equal(stored.rows[0].draft_edited_by, contactId)
      assert.equal(
        stored.rows[0].payload.briefing.sections[0].paragraphs[0].text,
        briefing.sections[0].paragraphs[0].text,
        'generated payload is unchanged',
      )
      const audit = await pool.query(
        `SELECT 1 FROM governance_audit
          WHERE target_id = $1 AND action = 'collective.briefing_edited'`,
        [candidateId],
      )
      assert.equal(audit.rowCount, 1)

      // The weekly digest must not replace an edited draft.
      await pool.query(
        `UPDATE collective_candidates SET state = 'stale'
          WHERE wg_slug = $1 AND proposer_service = 'negotiations-digest'
            AND id <> $2 AND state = 'proposed' AND draft_revision = 0
            AND COALESCE(payload->>'format', '') <> 'wg-negotiation-briefing-v2'`,
        [wg, randomUUID()],
      )
      const still = await pool.query(
        'SELECT state FROM collective_candidates WHERE id = $1',
        [candidateId],
      )
      assert.equal(still.rows[0].state, 'proposed')

      const accepted = await reviewCandidate({
        candidateId,
        reviewerAccountId: leadId,
        decision: 'accept',
      })
      assert.equal(accepted.state, 'accepted')
      const late = await saveBriefingDraft({
        candidateId,
        actorAccountId: contactId,
        briefing: edited,
      }).catch((e) => e)
      assert.equal(late.status, 409)
      assert.equal(late.code, 'invalid_state')

      await applyCandidate({ candidateId, actorAccountId: leadId })
      const published = await getBriefing({ wgSlug: wg, accountId: contactId })
      assert.equal(
        published.briefing.sections[0].paragraphs[0].text,
        'Adaptation, explained for someone new to the working group.',
      )
      assert.equal(
        published.briefing.sections.find((s) => s.id === 'wg_actions')
          .actions[0].title,
        'Edited first action',
      )
      assert.ok(
        published.claims.some(
          (c) =>
            c.text ===
            'Adaptation, explained for someone new to the working group.',
        ),
      )

      // Reset on a fresh proposal restores the generated text as a new revision.
      const second = await proposeBriefing({
        wgSlug: wg,
        briefing: {
          ...briefing,
          generatedAt: '2026-12-27T00:00:00.000Z',
          sections: briefing.sections.map((s, i) =>
            i === 0
              ? {
                  ...s,
                  paragraphs: [
                    ...s.paragraphs,
                    { text: 'Second proposal for the reset check.', cites: [] },
                  ],
                }
              : s,
          ),
        },
        period: 'Negotiations briefing test 2',
      })
      await saveBriefingDraft({
        candidateId: second.candidateId,
        actorAccountId: contactId,
        briefing: edited,
      })
      const reset = await resetBriefingDraft({
        candidateId: second.candidateId,
        actorAccountId: leadId,
      })
      assert.equal(reset.revision, 2)
      assert.equal(
        reset.briefing.sections[0].paragraphs[0].text,
        briefing.sections[0].paragraphs[0].text,
      )
      assert.equal(reset.history.length, 2)
    } finally {
      await cleanup()
      await pool.end()
    }
  },
)
