import test from 'node:test'
import assert from 'node:assert/strict'
import {
  doneOutcome,
  mergeDuplicates,
  queueTab,
  splitQueue,
} from '../shared/roleQueue.js'

const base = {
  kind: 'contact_point',
  bodySlug: 'ace',
  bodyLabel: 'ACE',
  title: 'Working Group Contact Point · ACE',
  originNote: '',
  returnNote: '',
}

const claims = [
  {
    ...base,
    id: 'a',
    accountId: 'p1',
    holderName: 'Person One',
    status: 'returned',
    returnNote: 'Denied',
    createdAt: '2026-12-25T08:23:03Z',
  },
  {
    ...base,
    id: 'b',
    accountId: 'p1',
    holderName: 'Person One',
    status: 'returned',
    returnNote: 'Denied',
    createdAt: '2026-12-25T08:23:40Z',
  },
  {
    ...base,
    id: 'c',
    accountId: 'p1',
    kind: 'gct_member',
    bodySlug: 'membership',
    bodyLabel: 'GCT · Membership',
    title: 'GCT Member · GCT · Membership',
    status: 'returned',
    returnNote: 'Denied',
    createdAt: '2026-12-25T08:24:01Z',
  },
  {
    ...base,
    id: 'd',
    accountId: 'p2',
    bodySlug: 'energy',
    bodyLabel: 'Energy',
    status: 'claimed',
    createdAt: '2026-12-26T10:00:00Z',
  },
  {
    ...base,
    id: 'e',
    accountId: 'p3',
    status: 'returned',
    returnNote: 'Please add the selection link.',
    createdAt: '2026-12-26T11:00:00Z',
  },
  {
    ...base,
    id: 'f',
    accountId: 'p4',
    status: 'confirmed',
    createdAt: '2026-12-18T10:00:00Z',
  },
  {
    ...base,
    id: 'g',
    accountId: 'p5',
    status: 'ended',
    createdAt: '2026-12-18T10:00:00Z',
  },
]

test('returned claims are sent back, and old "Denied" send-backs count as done', () => {
  assert.equal(queueTab({ status: 'claimed' }), 'new')
  assert.equal(
    queueTab({ status: 'returned', returnNote: 'Add a link' }),
    'sent_back',
  )
  assert.equal(queueTab({ status: 'returned', returnNote: 'Denied' }), 'done')
  assert.equal(queueTab({ status: 'confirmed' }), 'done')
  assert.equal(queueTab({ status: 'ended' }), 'done')
  assert.equal(doneOutcome({ status: 'ended' }), 'Denied')
  assert.equal(doneOutcome({ status: 'confirmed' }), 'Approved')
})

test('duplicate requests from the same person for the same role become one card', () => {
  const merged = mergeDuplicates(claims.slice(0, 2))
  assert.equal(merged.length, 1)
  assert.equal(merged[0].requestCount, 2)
  assert.deepEqual(merged[0].ids, ['a', 'b'])
})

test('the queue splits into New, Sent back and Done, grouped by team', () => {
  const split = splitQueue(claims)
  assert.deepEqual(split.counts, { new: 1, sent_back: 1, done: 4 })
  assert.deepEqual(
    split.groups.done.map((team) => [team.label, team.cards.length]),
    [
      ['ACE', 3],
      ['GCT · Membership', 1],
    ],
  )
  const ace = split.groups.done[0].cards.find((c) => c.accountId === 'p1')
  assert.equal(ace.requestCount, 2)
})

test('different people with the same role are not merged', () => {
  const merged = mergeDuplicates([
    { ...claims[3], id: 'x', accountId: 'p8' },
    { ...claims[3], id: 'y', accountId: 'p9' },
  ])
  assert.equal(merged.length, 2)
})

test('denied claims are done and shown as Denied', () => {
  assert.equal(queueTab({ status: 'denied', returnNote: '' }), 'done')
  assert.equal(doneOutcome({ status: 'denied' }), 'Denied')
  const split = splitQueue([
    {
      ...base,
      id: 'n1',
      accountId: 'p7',
      status: 'denied',
      returnNote: 'Denied',
      createdAt: '2026-12-25T08:23:03Z',
    },
    {
      ...base,
      id: 'n2',
      accountId: 'p7',
      status: 'denied',
      returnNote: 'Denied',
      createdAt: '2026-12-25T08:23:40Z',
    },
  ])
  assert.deepEqual(split.counts, { new: 0, sent_back: 0, done: 1 })
  assert.equal(split.groups.done[0].cards[0].requestCount, 2)
})

test('the denied status has a migration and a rollback script', async () => {
  const fs = await import('node:fs')
  const up = fs.readFileSync(
    new URL('../migrations/073_role_claim_denied.sql', import.meta.url),
    'utf8',
  )
  const down = fs.readFileSync(
    new URL(
      '../migrations/rollback/073_role_claim_denied.down.sql',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(up, /'denied'/)
  assert.match(down, /'claimed', 'returned', 'confirmed', 'ended'/)
  const server = fs.readFileSync(
    new URL('../server/lib/representation.js', import.meta.url),
    'utf8',
  )
  assert.match(server, /export async function denyClaim/)
  assert.match(server, /SET status = 'denied'/)
})
