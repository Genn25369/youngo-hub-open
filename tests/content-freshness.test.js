import test from 'node:test'
import assert from 'node:assert/strict'
import {
  catalogueEmptyState,
  freshnessCounts,
  freshnessState,
} from '../shared/resourceFreshness.js'

test('link health has distinct unknown, checked and needs-attention states', () => {
  assert.deepEqual(freshnessState({ status: 'needs_verification' }), {
    state: 'unknown',
    label: 'Link not checked yet',
    checkedOn: null,
  })
  assert.equal(
    freshnessState({ status: 'verified', checkedAt: '2026-12-16T10:00:00Z' })
      .label,
    'Link checked 16 Dec 2026',
  )
  assert.equal(
    freshnessState({
      status: 'verified',
      checkedAt: '2026-12-16T10:00:00Z',
      openIssues: 1,
    }).label,
    'Needs attention · issue reported · last checked 16 Dec 2026',
  )
  assert.equal(
    freshnessState({ status: 'needs_changes', checkedAt: null }).state,
    'attention',
  )
  assert.equal(freshnessState(undefined).state, 'unknown')
})

test('the checked-only empty state explains that nothing has been verified yet', () => {
  const items = Array.from({ length: 110 }, () => ({
    verification: { status: 'needs_verification', openIssues: 0 },
  }))
  const counts = freshnessCounts(items)
  assert.deepEqual(counts, {
    total: 110,
    unknown: 110,
    checked: 0,
    attention: 0,
    retired: 0,
  })
  const empty = catalogueEmptyState({
    counts,
    checkedOnly: true,
    otherFilters: false,
  })
  assert.equal(empty.title, 'No links have been checked yet')
  assert.match(
    empty.body,
    /All 110 resources are listed, but none has been through link review yet/,
  )
  assert.match(empty.body, /not an endorsement/)
  assert.equal(empty.action, 'clear_checked')

  const some = { ...counts, unknown: 107, checked: 3 }
  assert.equal(
    catalogueEmptyState({ counts: some, checkedOnly: true, otherFilters: true })
      .title,
    'No checked links match these filters',
  )
  assert.equal(
    catalogueEmptyState({
      counts: some,
      checkedOnly: false,
      otherFilters: true,
    }).action,
    'clear_all',
  )
  assert.equal(
    catalogueEmptyState({ counts: { total: 0 }, checkedOnly: false }).title,
    'The reviewed collection starts here',
  )
})

test('older checks fall due at the chosen interval and open reports remain visible', async () => {
  const { reviewTiming } = await import('../shared/resourceFreshness.js')
  const checkedAt = '2026-09-01T10:00:00Z'
  const due = Date.parse('2026-11-30T10:00:00Z')
  assert.equal(reviewTiming(checkedAt, undefined, due - 1).recheckDue, false)
  const v = {
    status: 'verified',
    checkedAt,
    ...reviewTiming(checkedAt, undefined, due),
  }
  assert.equal(v.recheckDue, true)
  assert.equal(reviewTiming(checkedAt, 180, due).recheckDue, false)
  assert.equal(reviewTiming(checkedAt, 30, due).recheckDue, true)
  assert.match(freshnessState(v).label, /Recheck due/)
  assert.match(freshnessState({ ...v, openIssues: 1 }).label, /issue reported/)
  const counts = freshnessCounts([{ verification: v }])
  assert.equal(counts.checked, 0)
  assert.equal(
    catalogueEmptyState({ counts, checkedOnly: true }).title,
    'No current checks',
  )
})
