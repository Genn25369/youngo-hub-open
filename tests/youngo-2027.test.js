import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import {
  GOAL_AREAS,
  REFORMS,
  attribution,
  canSeeConsultation,
  consultationEntry,
  consultationReturn,
  csvCell,
  isOpenForInput,
  isWithinInputWindow,
  nextModerationStatus,
  shouldAutoHide,
  tallyAnswers,
  validateAnswers,
  validateCall,
  validateCallPoint,
  validateTags,
} from '../shared/youngo2027.js'
import { buildXlsx } from '../server/lib/xlsxWriter.js'
import {
  canParticipate,
  deriveContext,
  publicConsultationCycle,
} from '../server/lib/youngo2027.js'

test('consultation return links only accept known local sections', () => {
  const next = '/2027/proposals'
  assert.equal(
    consultationReturn(
      new URL(consultationEntry('/signin', next), 'https://example.test')
        .search,
    ),
    next,
  )
  for (const invalid of [
    '//example.test/2027',
    'https://example.test/2027',
    '/2027/admin/details',
    '/2027?next=/admin',
  ]) {
    assert.equal(
      consultationReturn(new URLSearchParams({ next: invalid })),
      null,
    )
  }
})

test('the public consultation status discloses dates and only the published workplan', () => {
  const cycle = {
    id: 'internal-cycle-id',
    phase: 'draft',
    previewMode: true,
    closesAt: '2026-12-13T23:59:59Z',
    publicationDue: '2026-12-22',
    workplanUrl: 'https://example.test/workplan',
    recordUrl: 'https://example.test/internal-record',
  }
  assert.deepEqual(publicConsultationCycle(cycle), {
    phase: 'draft',
    opensAt: undefined,
    closesAt: cycle.closesAt,
    councilDraftDue: undefined,
    decisionDue: undefined,
    publicationDue: cycle.publicationDue,
    publishedAt: null,
    workplanUrl: '',
  })
  assert.equal(
    publicConsultationCycle({ ...cycle, phase: 'published' }).workplanUrl,
    cycle.workplanUrl,
  )
})

test('the form covers the ten goal areas and sixteen reforms', () => {
  assert.equal(GOAL_AREAS.length, 10)
  assert.equal(REFORMS.length, 16)
  assert.equal(
    REFORMS.find((r) => r.key === 'structure_reform').status2026,
    'in_progress',
  )
})

test('a verified Hub account can submit input once the cycle is open', () => {
  const open = { phase: 'open', previewMode: false }
  const pending = {
    id: 'a1',
    role: 'member',
    isVerified: false,
    hubAccessStatus: 'pending_course',
    membershipStatus: 'registered',
  }
  assert.equal(canParticipate(pending), true)
  assert.equal(deriveContext(pending, open).canWrite, false)
  assert.equal(
    deriveContext({ ...pending, isVerified: true }, open).canWrite,
    true,
  )
  assert.equal(
    deriveContext(pending, { phase: 'council_drafting' }).canWrite,
    false,
  )
  assert.equal(
    canParticipate({ ...pending, hubAccessStatus: 'suspended' }),
    false,
  )
  assert.equal(
    canParticipate({ ...pending, membershipStatus: 'terminated' }),
    false,
  )
  assert.equal(canParticipate({ ...pending, principalType: 'service' }), false)
  assert.equal(canParticipate(null), false)
})

test('call times stay suggestions until an admin confirms them', () => {
  const base = { title: 'Call 1', startsAt: '2026-12-03T14:00:00Z' }
  assert.equal(validateCall(base).value.timeConfirmed, false)
  assert.equal(
    validateCall({ ...base, timeConfirmed: 'yes' }).value.timeConfirmed,
    false,
  )
  assert.equal(
    validateCall({ ...base, timeConfirmed: true }).value.timeConfirmed,
    true,
  )
})

test('names show only on opt-in, never for minors, and minors lose the organization', () => {
  const tags = {
    organization: 'Org',
    region: 'Africa',
    wgs: ['energy'],
    roles: ['Member'],
  }
  assert.equal(
    attribution({ tags, showName: false, displayName: 'Ana' }).name,
    null,
  )
  assert.equal(
    attribution({ tags, showName: true, displayName: 'Ana' }).name,
    'Ana',
  )
  const minor = attribution({
    tags,
    showName: true,
    isMinor: true,
    displayName: 'Kid',
  })
  assert.equal(minor.name, null)
  assert.equal(minor.organization, null)
  const council = attribution(
    { tags, showName: true, isMinor: true, displayName: 'Kid' },
    { audience: 'council' },
  )
  assert.equal(council.name, null)
  assert.equal(council.organization, null, 'no minor personal data in exports')
  assert.equal(council.region, 'Africa')
  assert.equal(council.minor, true)
  assert.deepEqual(attribution({ tags }).wgLabels, ['Energy'])
})

test('tags are required, show_name is off by default and forced off for under-18s', () => {
  const missing = validateTags({})
  assert.equal(missing.ok, false)
  assert.ok(
    missing.fields.organization &&
      missing.fields.region &&
      missing.fields.under18,
  )
  const adult = validateTags({
    organization: 'Org',
    region: 'Africa',
    under18: false,
  })
  assert.equal(adult.ok, true)
  assert.equal(adult.value.showName, false)
  const minor = validateTags(
    { organization: 'Org', region: 'Africa', under18: false, showName: true },
    { accountUnder18: true },
  )
  assert.equal(minor.value.under18, true)
  assert.equal(minor.value.showName, false)
})

test('answers: ranking and reforms are required and capped, E1 is required for mandate holders', () => {
  const empty = validateAnswers({})
  assert.ok(empty.fields.b1 && empty.fields.c1)
  const tooMany = validateAnswers({
    b1: GOAL_AREAS.map((a) => a.key),
    c1: ['structure_reform'],
  })
  assert.ok(tooMany.fields.b1)
  const ok = validateAnswers({
    b1: ['reforms', 'bogus'],
    c1: ['structure_reform'],
    c2: '4',
    d1: { reforms: 'keep', x: 'drop' },
  })
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.value.b1, ['reforms'])
  assert.equal(ok.value.c2, 4)
  assert.deepEqual(ok.value.d1, { reforms: 'keep' })
  const mh = validateAnswers(
    { b1: ['reforms'], c1: ['structure_reform'] },
    { mandateHolder: true },
  )
  assert.ok(mh.fields.e1)
})

test('phase rules: draft is closed unless preview is on for preview roles', () => {
  const draft = { phase: 'draft', previewMode: false }
  assert.equal(canSeeConsultation(draft, { previewAccess: true }), false)
  const preview = { phase: 'draft', previewMode: true }
  assert.equal(isOpenForInput(preview, { previewAccess: true }), true)
  assert.equal(isOpenForInput(preview, { previewAccess: false }), false)
  assert.equal(isOpenForInput({ phase: 'open' }), true)
  const windowed = {
    phase: 'open',
    opensAt: '2026-11-30T00:00:00.000Z',
    closesAt: '2026-12-13T23:59:00.000Z',
  }
  assert.equal(
    isOpenForInput(windowed, { now: Date.parse('2026-12-01T12:00:00.000Z') }),
    true,
  )
  assert.equal(
    isWithinInputWindow(windowed, Date.parse('2026-12-13T23:59:00.000Z')),
    true,
  )
  assert.equal(
    isOpenForInput(windowed, { now: Date.parse('2026-12-14T00:00:00.000Z') }),
    false,
  )
  assert.equal(
    isOpenForInput(
      { phase: 'open', opensAt: '2026-12-20T00:00:00.000Z' },
      { now: Date.parse('2026-12-01T00:00:00.000Z') },
    ),
    false,
  )
  assert.equal(
    isOpenForInput(
      {
        phase: 'draft',
        previewMode: true,
        closesAt: '2020-01-01T00:00:00.000Z',
      },
      { previewAccess: true, now: Date.parse('2026-12-14T00:00:00.000Z') },
    ),
    true,
  )
  assert.equal(
    isOpenForInput({ phase: 'council_drafting' }, { previewAccess: true }),
    false,
  )
  assert.equal(canSeeConsultation({ phase: 'council_drafting' }), true)
})

test('moderation transitions and the three-flag rule', () => {
  assert.equal(shouldAutoHide(2, 'published'), false)
  assert.equal(shouldAutoHide(3, 'published'), true)
  assert.equal(shouldAutoHide(3, 'pending'), false)
  assert.equal(nextModerationStatus('approve', 'pending'), 'published')
  assert.equal(nextModerationStatus('restore', 'hidden'), 'published')
  assert.equal(nextModerationStatus('hide', 'published'), 'hidden')
  assert.equal(nextModerationStatus('approve', 'published'), null)
})

test('call points keep a speaker name only when agreed and never for minors', () => {
  const base = {
    text: 'A point raised on the call.',
    goalArea: 'reforms',
    pointType: 'concern',
  }
  assert.equal(
    validateCallPoint({ ...base, speakerName: 'Ana' }).value.showName,
    false,
  )
  assert.equal(
    validateCallPoint({ ...base, speakerName: 'Ana', nameAgreed: true }).value
      .showName,
    true,
  )
  const minor = validateCallPoint({
    ...base,
    speakerName: 'Kid',
    nameAgreed: true,
    speakerUnder18: true,
    organization: 'School',
  })
  assert.equal(minor.value.showName, false)
  assert.equal(minor.value.tags.organization, '')
})

test('aggregates are suppressed below five respondents', () => {
  const rows = [1, 2, 3, 4].map(() => ({ key: 'b1', value: ['reforms'] }))
  assert.equal(tallyAnswers(rows).suppressed, true)
  rows.push({ key: 'b1', value: ['advocacy', 'reforms'] })
  const tally = tallyAnswers(rows)
  assert.equal(tally.suppressed, false)
  assert.equal(tally.counts.b1.reforms, 4 * 5 + 4)
})

test('CSV cells cannot start a formula', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`)
  assert.equal(csvCell(['a', 'b']), 'a; b')
})

test('the XLSX writer produces a readable zip with one sheet per table', () => {
  const file = buildXlsx([
    {
      name: 'Sheet A',
      columns: [{ key: 'a', label: 'A' }],
      rows: [{ a: 'x & <y>' }, { a: 3 }],
    },
    { name: 'Sheet B', columns: [{ key: 'b', label: 'B' }], rows: [] },
  ])
  assert.equal(file.readUInt32LE(0), 0x04034b50)
  const text = file.toString('utf8')
  assert.ok(text.includes('xl/worksheets/sheet2.xml'))
  assert.ok(text.includes('x &amp; &lt;y&gt;'))
  assert.ok(text.includes('<sheet name="Sheet A"'))
})

// ----- PostgreSQL-backed workflow ------------------------------------------

const databaseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL

test(
  'YOUNGO 2027 workflow: preview, form, board, moderation, calls and export',
  { skip: databaseUrl ? false : 'DATABASE_URL is not set' },
  async (t) => {
    process.env.DATABASE_URL = databaseUrl
    const { getPool } = await import('../server/lib/db.js')
    const svc = await import('../server/lib/youngo2027.js')
    const pool = getPool()
    t.after(() => pool.end())

    const suffix = randomUUID().slice(0, 8)
    async function makeAccount(name, role = 'member', extra = {}) {
      const email = `y27-${name.toLowerCase().replace(/\W/g, '')}-${suffix}@example.test`
      const { rows } = await pool.query(
        `INSERT INTO hub_accounts (email, password_hash, password_salt, name, entity_type,
           membership_track, country, membership_policy_version, role, member_status, hub_access_status)
         VALUES ($1,'x','x',$2,'individual','network','Kenya','test',$3,'verified','active') RETURNING id`,
        [email, name, role],
      )
      return {
        id: rows[0].id,
        email,
        name,
        role,
        isVerified: true,
        isMandateHolder: [
          'admin',
          'focal_point',
          'wg_contact',
          'ngo_admin',
        ].includes(role),
        under18: false,
        organizationName: 'Test Org',
        region: 'Africa',
        wgInterests: ['energy'],
        ...extra,
      }
    }
    const admin = await makeAccount('Admin Person', 'admin')
    const member = await makeAccount('Member Person')
    const minor = await makeAccount('Minor Person', 'member', { under18: true })
    const flaggers = await Promise.all(
      [1, 2, 3].map((n) => makeAccount(`Flagger ${n}`)),
    )
    const council = await makeAccount('Council Person')
    const facilitator = await makeAccount('Facilitator Person')

    // Start from a known state.
    const cycle = await svc.loadCycle(pool)
    await pool.query(
      "UPDATE consult_cycles SET phase='draft', preview_mode=false WHERE id=$1",
      [cycle.id],
    )
    await pool.query('DELETE FROM consult_proposals WHERE cycle_id=$1', [
      cycle.id,
    ])
    await pool.query('DELETE FROM consult_inputs WHERE cycle_id=$1', [cycle.id])

    // Draft without preview: nobody sees it, writes are refused.
    const closed = await svc.getOverview(member)
    assert.equal(closed.access.canSee, false)
    await assert.rejects(svc.listProposals(member), { status: 403 })

    // Preview on: the admin sees it as open, an ordinary member still does not.
    const reason = 'Council preview test run'
    await assert.rejects(
      svc.updateCycle(member, { previewMode: true, reason }),
      { status: 403 },
    )
    await svc.updateCycle(admin, { previewMode: true, reason })
    const adminView = await svc.getOverview(admin)
    assert.equal(adminView.access.preview, true)
    assert.equal(adminView.access.canWrite, true)
    assert.equal((await svc.getOverview(member)).access.canSee, false)
    assert.ok(
      adminView.calls.length >= 3,
      'the three proposed calls are seeded',
    )
    assert.ok(
      adminView.calls.every((call) => call.timeConfirmed === false),
      'seeded call times start as suggestions',
    )

    // Demo data loads and clears.
    const demo = await svc.loadDemo(admin, { reason })
    assert.ok(demo.proposals >= 4)
    const demoBoard = await svc.listProposals(admin)
    assert.ok(demoBoard.proposals.every((p) => p.demo))
    assert.ok(
      demoBoard.proposals.every((p) => p.status === 'published'),
      'pending demo items stay off the board',
    )
    await svc.clearDemo(admin, { reason })
    assert.equal((await svc.listProposals(admin)).proposals.length, 0)

    // Open the consultation.
    await svc.updateCycle(admin, {
      phase: 'open',
      previewMode: false,
      opensAt: null,
      closesAt: null,
      reason,
    })

    // Proposals need tags first.
    await assert.rejects(
      svc.createProposal(member, {
        title: 'A proposal',
        body: 'A body that is long enough.',
        goalArea: 'reforms',
      }),
      { status: 409 },
    )
    const tags = {
      organization: 'Test Org',
      region: 'Africa',
      wgs: ['energy'],
      under18: false,
      showName: false,
    }
    const answers = {
      b1: ['reforms', 'advocacy'],
      c1: ['structure_reform'],
      c2: 5,
      b2: 'More training.',
    }
    const tagsOnly = await svc.saveTags(member, { tags })
    assert.equal(tagsOnly.participant.submittedAt, null)
    assert.deepEqual(tagsOnly.answers, {})
    assert.equal(tagsOnly.participant.tags.organization, tags.organization)

    const saved = await svc.saveResponse(member, { tags, answers })
    assert.deepEqual(saved.answers.b1, ['reforms', 'advocacy'])
    assert.equal(saved.participant.tags.showName, false)

    const proposal = await svc.createProposal(member, {
      title: 'Interpretation for calls',
      body: 'Offer interpretation on every constituency call.',
      goalArea: 'inclusion',
    })
    assert.equal(proposal.status, 'published')
    assert.equal(proposal.by.name, null, 'no name without opt-in')
    assert.equal(proposal.by.organization, 'Test Org')

    // Opting in to the name updates existing posts; opting out removes it.
    const tagsUpdated = await svc.saveTags(member, {
      tags: { ...tags, showName: true },
    })
    assert.deepEqual(tagsUpdated.answers, saved.answers)
    assert.deepEqual(
      tagsUpdated.participant.submittedAt,
      saved.participant.submittedAt,
    )
    let board = await svc.listProposals(member)
    assert.equal(board.proposals[0].by.name, 'Member Person')
    await svc.saveTags(member, { tags })
    board = await svc.listProposals(member)
    assert.equal(board.proposals[0].by.name, null)

    // Votes: one per member, withdrawable.
    assert.equal((await svc.setVote(admin, proposal.id, true)).upvotes, 1)
    assert.equal((await svc.setVote(admin, proposal.id, true)).upvotes, 1)
    assert.equal((await svc.setVote(admin, proposal.id, false)).upvotes, 0)

    // Under-18: forced pending, never named, organization hidden.
    await svc.saveResponse(minor, {
      tags: { ...tags, under18: false, showName: true },
      answers,
    })
    const minorPost = await svc.createProposal(minor, {
      title: 'Youth summaries',
      body: 'Child-friendly summaries of each decision please.',
      goalArea: 'inclusion',
    })
    assert.equal(minorPost.status, 'pending')
    assert.equal(minorPost.by.name, null)
    assert.equal(minorPost.by.organization, null)
    const memberBoard = await svc.listProposals(member)
    assert.ok(
      !memberBoard.proposals.some((p) => p.id === minorPost.id),
      'pending posts stay hidden from others',
    )
    assert.ok(
      (await svc.listProposals(minor)).proposals.some(
        (p) => p.id === minorPost.id,
      ),
      'author sees own pending post',
    )

    // Moderation: only moderators; every action is logged.
    await assert.rejects(svc.moderationQueue(member), { status: 403 })
    const queue = await svc.moderationQueue(admin)
    assert.ok(
      queue.items.some((i) => i.id === minorPost.id && i.status === 'pending'),
    )
    await assert.rejects(
      svc.moderate(admin, 'proposal', minorPost.id, 'approve', ''),
      { status: 400 },
    )
    await svc.moderate(
      admin,
      'proposal',
      minorPost.id,
      'approve',
      'Checked by safeguarding',
    )

    // Three flags hide a post automatically; a moderator restores it.
    for (const flagger of flaggers)
      await svc.flagItem(flagger, 'proposal', proposal.id, 'test')
    const hiddenBoard = await svc.listProposals(admin)
    assert.ok(!hiddenBoard.proposals.some((p) => p.id === proposal.id))
    await svc.moderate(
      admin,
      'proposal',
      proposal.id,
      'restore',
      'Flags were not justified',
    )
    const log = (await svc.moderationQueue(admin)).log
    assert.deepEqual(
      log
        .filter((entry) => [proposal.id, minorPost.id].includes(entry.targetId))
        .map((e) => e.action)
        .sort(),
      ['approve', 'auto_hide', 'restore'],
    )
    await assert.rejects(
      pool.query('DELETE FROM consult_moderation_actions WHERE cycle_id=$1', [
        cycle.id,
      ]),
      /append-only/,
    )
    const audits = await pool.query(
      "SELECT action FROM governance_audit WHERE actor_id=$1 AND action LIKE 'youngo2027.%'",
      [admin.id],
    )
    assert.ok(
      audits.rows.some((r) => r.action === 'youngo2027.moderation.restore'),
    )
    assert.ok(audits.rows.some((r) => r.action === 'youngo2027.phase.changed'))

    // Comments.
    const comment = await svc
      .addComment(flaggers[0], proposal.id, { body: 'Yes please.' })
      .catch((e) => e)
    assert.equal(comment.status, 409, 'commenters need tags too')
    await svc.saveResponse(flaggers[0], { tags, answers })
    const ok = await svc.addComment(flaggers[0], proposal.id, {
      body: 'Yes please.',
    })
    assert.equal(ok.status, 'published')

    // Calls: RSVP, facilitator logging into the same pool.
    const callTitle = 'Synthetic future consultation call'
    const scheduled = await svc.saveCall(admin, null, {
      title: callTitle,
      startsAt: new Date(Date.now() + 86_400_000).toISOString(),
      durationMin: 90,
    })
    const call = scheduled.calls.find((entry) => entry.title === callTitle)
    const rsvp = await svc.setRsvp(member, call.id, true)
    assert.equal(rsvp.calls.find((c) => c.id === call.id).going, true)
    await assert.rejects(
      svc.logCallPoint(facilitator, call.id, {
        text: 'Point',
        goalArea: 'reforms',
        pointType: 'concern',
      }),
      { status: 403 },
    )
    await svc.setRole(admin, {
      email: facilitator.email,
      role: 'facilitator',
      reason,
    })
    await svc.setRole(admin, { email: council.email, role: 'council', reason })
    const logged = await svc.logCallPoint(facilitator, call.id, {
      text: 'Run trainings in two time zones so everyone can join.',
      goalArea: 'capacity_building',
      pointType: 'proposal',
      speakerName: 'Speaker X',
      nameAgreed: true,
      region: 'Asia-Pacific',
      publishAsProposal: true,
    })
    assert.ok(logged.proposalId)
    const fromCall = (await svc.listProposals(member)).proposals.find(
      (p) => p.id === logged.proposalId,
    )
    assert.equal(fromCall.source, 'call')
    assert.equal(fromCall.callSequence, call.sequence)
    assert.equal(fromCall.by.name, 'Speaker X')
    const points = await svc.listCallPoints(council, call.id)
    assert.equal(points.points.length, 1)
    await svc.setAttendeeCount(facilitator, call.id, 42)
    for (const empty of ['', null, false])
      await assert.rejects(svc.setAttendeeCount(facilitator, call.id, empty), {
        status: 400,
      })
    assert.equal(
      (await svc.setAttendeeCount(facilitator, call.id, 0)).attendeeCount,
      0,
    )

    // Export: Council and admin only; names only for opt-in; source column.
    await assert.rejects(svc.buildExport(member, 'csv'), { status: 403 })
    const csv = await svc.buildExport(council, 'csv')
    const body = String(csv.body)
    assert.ok(body.includes('call_point'))
    assert.ok(body.includes('form_answer'))
    assert.ok(body.includes('Speaker X'))
    assert.ok(
      !body.includes('Member Person'),
      'opted-out names are not exported',
    )
    assert.ok(!body.includes('Minor Person'), 'minors are never named')
    const xlsx = await svc.buildExport(admin, 'xlsx')
    assert.equal(xlsx.body.readUInt32LE(0), 0x04034b50)

    // Outside the open phase everything is read-only.
    await svc.updateCycle(admin, { phase: 'council_drafting', reason })
    await assert.rejects(svc.setVote(member, proposal.id, true), {
      status: 409,
    })
    await assert.rejects(svc.saveResponse(member, { tags, answers }), {
      status: 409,
    })
    assert.ok(
      (await svc.listProposals(member)).proposals.length >= 2,
      'the board stays readable',
    )

    // Apply the goal-area filter before the board limit.
    await pool.query(
      "INSERT INTO consult_proposals (cycle_id, author_account_id, goal_area, title, body, demo_votes) SELECT $1, $2, 'reforms', 'Synthetic busy board ' || seq, 'A proposal outside the selected goal area.', 1000 FROM generate_series(1, 300) AS seq",
      [cycle.id, member.id],
    )
    assert.ok(
      !(await svc.listProposals(member)).proposals.some(
        (p) => p.id === proposal.id,
      ),
    )
    const inclusion = await svc.listProposals(member, { area: 'inclusion' })
    assert.ok(inclusion.proposals.some((p) => p.id === proposal.id))
    assert.ok(inclusion.proposals.every((p) => p.goalArea === 'inclusion'))
    await assert.rejects(svc.listProposals(member, { area: 'unknown' }), {
      status: 400,
    })

    // Leave the shared database as the migration created it.
    await pool.query('DELETE FROM consult_proposals WHERE cycle_id=$1', [
      cycle.id,
    ])
    await pool.query('DELETE FROM consult_inputs WHERE cycle_id=$1', [cycle.id])
    await pool.query('DELETE FROM consult_calls WHERE id=$1', [call.id])
    await pool.query('DELETE FROM consult_roles WHERE cycle_id=$1', [cycle.id])
    await pool.query('DELETE FROM consult_participants WHERE cycle_id=$1', [
      cycle.id,
    ])
    await pool.query(
      'UPDATE consult_cycles SET phase=$2, preview_mode=$3, opens_at=$4, closes_at=$5 WHERE id=$1',
      [
        cycle.id,
        cycle.phase,
        cycle.previewStored,
        cycle.opensAt,
        cycle.closesAt,
      ],
    )
  },
)
