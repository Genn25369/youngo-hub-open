import test from 'node:test'
import assert from 'node:assert/strict'
import {
  deriveHubAuthority,
  derivePlatformAuthority,
} from '../server/modules/authority/policy.ts'
import { planDecisionTransition } from '../server/modules/platform/decisionPolicy.ts'

const account = {
  role: 'member',
  membership_track: 'constituency_work',
  constituency_work_status: 'active',
  membership_status: 'active',
  hub_access_status: 'active',
}
const assignments = [
  { scope_type: 'body', scope_id: 'finance', role: 'coordinator' },
  { scope_type: 'team', scope_id: 'content_publisher', role: 'member' },
]

test('typed authority preserves technical administration without representative authority', () => {
  const admin = derivePlatformAuthority({ ...account, role: 'admin' }, [])
  assert.equal(admin.admin, true)
  assert.equal(admin.manages('finance'), false)
  assert.equal(admin.publisher, false)
  const coordinator = derivePlatformAuthority(account, assignments)
  assert.equal(coordinator.manages('finance'), true)
  assert.equal(coordinator.manages('adaptation'), false)
  assert.equal(coordinator.publisher, true)
  const member = derivePlatformAuthority(account, [
    { ...assignments[0], role: 'member' },
  ])
  assert.equal(member.participates('finance'), true)
  assert.equal(member.manages('finance'), false)
})

test('membership gates continue to deny suspended, ended and Network authority', () => {
  for (const changes of [
    { hub_access_status: 'suspended' },
    { membership_status: 'expired' },
    { membership_status: 'terminated' },
  ])
    assert.equal(
      derivePlatformAuthority({ ...account, ...changes }, assignments),
      null,
    )
  assert.equal(derivePlatformAuthority(undefined, assignments), null)
  for (const changes of [
    { membership_track: 'network' },
    { constituency_work_status: 'pending_onboarding' },
    { membership_status: 'registered' },
  ]) {
    const access = derivePlatformAuthority(
      { ...account, ...changes },
      assignments,
    )
    assert.equal(access.manages('finance'), false)
    assert.equal(access.participates('finance'), false)
    assert.equal(access.publisher, false)
  }
  assert.equal(
    derivePlatformAuthority(
      { ...account, membership_status: 'renewal_due' },
      assignments,
    ).manages('finance'),
    true,
  )
})

test('Hub capabilities retain contact, publishing and negotiation scope boundaries', () => {
  const member = deriveHubAuthority({
    role: 'member',
    teamRoles: [],
    wgAssignments: [],
    negotiationAssignments: [],
  })
  assert.deepEqual(member.capabilities, [
    'hub.read',
    'intelligence.query',
    'intelligence.writeback.propose',
  ])
  const scoped = deriveHubAuthority({
    role: 'member',
    teamRoles: ['content_editor'],
    wgAssignments: [{ wgSlug: 'finance', role: 'contact' }],
    negotiationAssignments: [
      {
        scopeType: 'negotiation_project',
        scopeId: 'test-project',
        role: 'reviewer',
      },
    ],
  })
  for (const capability of [
    'content.draft',
    'intelligence.contacts.read',
    'wg.manage:finance',
    'negotiations.candidates.review:negotiation_project:test-project',
  ])
    assert.ok(scoped.capabilities.includes(capability))
  for (const capability of [
    'content.publish',
    'wg.manage:adaptation',
    'intelligence.writeback.apply',
    'negotiations.candidates.apply:negotiation_project:test-project',
  ])
    assert.equal(scoped.capabilities.includes(capability), false)
})

const now = new Date('2026-10-04T12:00:00Z')
const decision = {
  stage: 'voting',
  process: 'standard',
  version: 4,
  deadline_at: null,
  snap_hours: 24,
}
const input = {
  version: 4,
  stage: 'adopted',
  reason: 'Record the reviewed ballot.',
  evidence: 'Synthetic ballot evidence',
  electorateSize: 100,
  votesFor: 4,
  votesAgainst: 2,
}
const noFlags = { red: false, grey: false }
const plan = (changes = {}, snapshot = {}, flags = noFlags) =>
  planDecisionTransition(
    { ...decision, ...snapshot },
    { ...input, ...changes },
    flags,
    now,
  )
const rejected = (
  run,
  status,
  code = status === 409 ? 'conflict' : 'validation',
) =>
  assert.throws(run, (error) => error.status === status && error.code === code)

test('vote policy retains rounded quorum and inclusive two-thirds approval', () => {
  assert.equal(plan().next, 'adopted')
  assert.equal(
    plan({ stage: 'not_adopted', votesFor: 3, votesAgainst: 3 }).next,
    'not_adopted',
  )
  rejected(
    () => plan({ electorateSize: 101, votesFor: 5, votesAgainst: 0 }),
    409,
  )
  rejected(() => plan({ votesFor: 3, votesAgainst: 2 }), 409)
  rejected(() => plan({ votesAgainst: '2' }), 400)
  rejected(() => plan({ electorateSize: 1, votesFor: 2, votesAgainst: 0 }), 400)
  rejected(() => plan({ stage: 'not_adopted' }), 409)
})

test('transition policy rejects stale versions, closed states and premature progression', () => {
  rejected(() => plan({ version: 3 }), 409)
  rejected(() => plan({ stage: 'unknown' }), 409)
  rejected(() => plan({}, { stage: 'adopted' }), 409)
  rejected(() => plan({}, { deadline_at: '2026-10-04T12:00:01Z' }), 409)
  assert.equal(plan({}, { deadline_at: now }).next, 'adopted')
  assert.equal(
    plan({ stage: 'withdrawn' }, { deadline_at: '2026-10-05T12:00:00Z' }).next,
    'withdrawn',
  )
})

test('consensus adoption requires red-flag resolution and acknowledgement of reservations', () => {
  rejected(
    () => plan({}, { stage: 'decision' }, { red: true, grey: false }),
    409,
  )
  rejected(
    () => plan({}, { stage: 'decision' }, { red: false, grey: true }),
    400,
  )
  const accepted = plan(
    { reservations: 'Review next month.' },
    { stage: 'decision' },
    { red: false, grey: true },
  )
  assert.match(accepted.reason, /Reservations considered: Review next month\./)
  assert.equal(accepted.electorate, null)
  assert.equal(accepted.deadline, null)
})

test('formal veto retains each independent threshold and mandatory evidence', () => {
  const veto = {
    stage: 'withdrawn',
    outcomeBasis: 'formal_veto',
    vetoOrganisations: 0,
    vetoGlobalSouth: 0,
    vetoBodies: 0,
  }
  rejected(() => plan(veto), 409)
  for (const counts of [
    { vetoOrganisations: 20 },
    { vetoOrganisations: 6, vetoGlobalSouth: 6 },
    { vetoBodies: 5 },
  ]) {
    const accepted = plan({ ...veto, ...counts })
    assert.match(accepted.reason, /^Formal veto:/)
    assert.ok(accepted.veto)
  }
  rejected(() => plan({ ...veto, vetoBodies: 5, evidence: '' }), 400)
  rejected(() => plan({ ...veto, vetoBodies: 5 }, { stage: 'decision' }), 409)
  rejected(
    () => plan({ ...veto, vetoGlobalSouth: 7, vetoOrganisations: 6 }),
    400,
  )
})
