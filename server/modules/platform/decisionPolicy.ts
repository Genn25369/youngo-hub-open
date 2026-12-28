import {
  DECISION_STATES,
  transitionDeadline,
  type Decision,
  type DecisionState,
} from '../../../shared/platform.ts'
import { fail, text, type Input } from './validation.ts'

export interface DecisionSnapshot {
  stage: DecisionState
  process: Decision['process']
  version: number
  deadline_at: string | Date | null
  snap_hours: string | number | null
}
export interface UnresolvedFlags {
  red: boolean
  grey: boolean
}

function parseDecisionStage(value: string): DecisionState {
  if (!DECISION_STATES.includes(value as DecisionState))
    fail(409, 'This transition is not allowed.')
  return value as DecisionState
}

// Pure policy: the service loads and locks the records, then applies this exact
// plan and records its audit entry in the same transaction.
export function planDecisionTransition(
  d: DecisionSnapshot,
  input: Input,
  flags: UnresolvedFlags,
  now: Date,
) {
  if (d.version !== input.version)
    fail(409, 'The proposal changed. Review its current version.')
  const requestedStage = text(input, 'stage')
  let reason = text(input, 'reason', 3000)
  const next = parseDecisionStage(requestedStage)
  const allowed: Record<string, string[]> = {
    draft: ['consultation', 'withdrawn'],
    consultation: ['revision', 'withdrawn'],
    revision: ['decision', 'withdrawn'],
    decision: ['adopted', 'voting', 'withdrawn'],
    voting: ['adopted', 'not_adopted', 'withdrawn'],
  }
  if (!allowed[d.stage]?.includes(next))
    fail(409, 'This transition is not allowed.')
  if (
    next !== 'withdrawn' &&
    d.deadline_at &&
    new Date(d.deadline_at).getTime() > now.getTime()
  )
    fail(409, 'Wait for the current response period to end.')
  let evidence = '',
    electorate: number | null = null,
    forVotes: number | null = null,
    against: number | null = null
  if (next === 'adopted' || next === 'not_adopted') {
    evidence = text(input, 'evidence', 3000)
    if (d.stage === 'decision') {
      if (flags.red)
        fail(
          409,
          'Resolve the outstanding red flags or use the voting process.',
        )
    }
    if (d.stage === 'decision') {
      if (flags.grey)
        reason += `\nReservations considered: ${text(input, 'reservations', 3000)}`
    }
    if (d.stage === 'voting') {
      if (
        ![input.electorateSize, input.votesFor, input.votesAgainst].every(
          (v) => typeof v === 'number' && Number.isSafeInteger(v),
        )
      )
        fail(400, 'Enter all three vote counts explicitly.')
      electorate = Number(input.electorateSize)
      forVotes = Number(input.votesFor)
      against = Number(input.votesAgainst)
      if (
        ![electorate, forVotes, against].every(Number.isInteger) ||
        electorate < 1 ||
        forVotes < 0 ||
        against < 0 ||
        forVotes + against > electorate
      )
        fail(400, 'Enter valid eligible-seat and vote counts.')
      if (forVotes + against < Math.ceil(electorate * 0.05))
        fail(
          409,
          'The vote did not meet quorum. Withdraw the proposal and record the ballot evidence.',
        )
      const passed = forVotes * 3 >= (forVotes + against) * 2
      if ((next === 'adopted') !== passed)
        fail(
          409,
          'The recorded vote does not support this outcome (5% quorum, two-thirds approval).',
        )
    }
  }
  const outcomeBasis = text(input, 'outcomeBasis', 40, false)
  let veto:
    | {
        organisations: number
        globalSouthOrganisations: number
        bodies: number
      }
    | undefined
  if (outcomeBasis && !['process', 'formal_veto'].includes(outcomeBasis))
    fail(400, 'Choose a recognised outcome basis.')
  if (outcomeBasis === 'formal_veto') {
    if (d.stage !== 'voting' || next !== 'withdrawn')
      fail(409, 'A formal veto stops the vote and withdraws the proposal.')
    const organisations = Number(input.vetoOrganisations),
      south = Number(input.vetoGlobalSouth),
      bodies = Number(input.vetoBodies)
    if (
      ![organisations, south, bodies].every(Number.isSafeInteger) ||
      Math.min(organisations, south, bodies) < 0 ||
      south > organisations
    )
      fail(400, 'Enter valid represented organisation and body counts.')
    if (organisations < 20 && south < 6 && bodies < 5)
      fail(409, 'The formal veto threshold has not been met.')
    evidence = text(input, 'evidence', 3000)
    veto = { organisations, globalSouthOrganisations: south, bodies }
    reason = `Formal veto: ${reason}`
  }
  if (next === 'withdrawn' && !evidence)
    evidence = text(input, 'evidence', 3000, false)
  const deadline = transitionDeadline(
    d.process,
    next,
    now,
    Number(d.snap_hours),
  )
  return {
    expectedVersion: d.version,
    next,
    reason,
    evidence,
    electorate,
    forVotes,
    against,
    veto,
    deadline,
  }
}
