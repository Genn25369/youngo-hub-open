import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { testDatabaseUrl } from '../scripts/ci/runtime.mjs'
import { getPool } from '../server/lib/db.js'
import {
  canViewVerifiedMembers,
  listVerifiedMembers,
  restoreUnsubscribedToVerifiedList,
} from '../server/lib/verifiedMembers.js'
import {
  applyVerifiedImport,
  planVerifiedImport,
} from '../server/lib/verifiedMembersImport.js'
import { unsubscribeFromConstituency } from '../server/lib/constituencyUnsubscribe.js'

const skip = !process.env.TEST_DATABASE_URL && 'TEST_DATABASE_URL is not set'
const tag = randomUUID().slice(0, 8)
const domain = `verified-${tag}.example.invalid`
const addr = (n) => `person${n}@${domain}`
let pool

before(async () => {
  if (!process.env.TEST_DATABASE_URL) return
  process.env.DATABASE_URL = testDatabaseUrl()
  pool = getPool()
  const ready = await pool.query(
    "SELECT to_regclass('public.constituency_members') AS name",
  )
  if (!ready.rows[0].name)
    throw new Error('Migrate TEST_DATABASE_URL (068) before this test.')
})

after(async () => {
  if (!pool) return
  await pool.query(
    'DELETE FROM constituency_members WHERE address_key LIKE $1',
    [`%@${domain}`],
  )
  for (const table of [
    'mail_unsubscribe_register',
    'mail_external_suppressions',
    'mail_external_destinations',
  ])
    await pool.query(`DELETE FROM ${table} WHERE address_key LIKE $1`, [
      `%@${domain}`,
    ])
})

test('only admins and the Membership Team may view the list', () => {
  assert.equal(canViewVerifiedMembers(null, null), false)
  assert.equal(
    canViewVerifiedMembers({ role: 'admin' }, { teamRoles: [] }),
    true,
  )
  assert.equal(
    canViewVerifiedMembers(
      { role: 'member' },
      { teamRoles: ['membership_team'] },
    ),
    true,
  )
  for (const role of ['member', 'wg_contact', 'focal_point'])
    assert.equal(
      canViewVerifiedMembers({ role }, { teamRoles: ['content_editor'] }),
      false,
      role,
    )
})

test('the import plan checks the files before anything is written', () => {
  const listCsv =
    'email,source\nA@x.org,constituency_list\na@x.org,both\nb@x.org,both\n'
  const ok = planVerifiedImport({
    listCsv,
    removalsCsv:
      'email,kind,reason,source,requested_at,name\nb@x.org,leaving_request,asked to leave,contact_inbox,2026-12-10T11:33:39Z,B\n',
  })
  assert.deepEqual(ok.errors, [])
  assert.deepEqual(ok.counts, {
    listRows: 3,
    unique: 2,
    duplicates: 1,
    removals: 1,
    current: 1,
  })
  const bad = planVerifiedImport({
    listCsv,
    removalsCsv:
      'email,kind,reason\nc@x.org,unsubscribed,gone\nb@x.org,forgotten,\n',
  })
  assert.ok(bad.errors.some((e) => /not on the list: c@x.org/.test(e)))
  assert.ok(bad.errors.some((e) => /Unknown removal kind/.test(e)))
  assert.ok(bad.errors.some((e) => /needs a reason/.test(e)))
})

test(
  'import, removal record, search and an unsubscribe keep the list current',
  { skip },
  async () => {
    const listCsv =
      'email,source\n' +
      [1, 2, 3, 4, 5].map((n) => `${addr(n)},constituency_list`).join('\n')
    const removalsCsv =
      'email,kind,reason,source,requested_at,name\n' +
      `${addr(2)},unsubscribed,Unsubscribed from YOUNGO constituency mailings,contact_inbox,2026-12-11T08:25:48Z,Two\n` +
      `${addr(3)},leaving_request,leaving Youngo,contact_inbox,2026-12-10T11:33:39Z,Three\n`
    const plan = planVerifiedImport({ listCsv, removalsCsv })
    assert.deepEqual(plan.errors, [])
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await applyVerifiedImport(client, plan, {
        batch: `test-${tag}`,
      })
      assert.equal(result.inserted, 5)
      assert.equal(result.removed, 2)
      // Re-running changes nothing.
      const again = await applyVerifiedImport(client, plan, {
        batch: `test-${tag}`,
      })
      assert.equal(again.inserted, 0)
      assert.equal(again.removed, 0)
      await client.query('COMMIT')
    } finally {
      client.release()
    }

    const current = await listVerifiedMembers({ search: domain }, pool)
    assert.equal(current.total, 3)
    assert.deepEqual(
      current.items.map((i) => i.email),
      [addr(1), addr(4), addr(5)],
    )
    const removed = await listVerifiedMembers(
      { status: 'removed', search: domain },
      pool,
    )
    assert.equal(removed.total, 2)
    const leaving = removed.items.find((i) => i.email === addr(3))
    assert.equal(leaving.removalKind, 'leaving_request')
    assert.equal(leaving.removalReason, 'leaving Youngo')
    assert.equal(leaving.name, 'Three')
    assert.equal(leaving.hubAccount, null)
    assert.equal(
      new Date(leaving.removalRequestedAt).toISOString(),
      '2026-12-10T11:33:39.000Z',
    )
    assert.ok(current.summary.current >= 3 && current.summary.removed >= 2)

    // Search is literal: % and _ do not act as wildcards.
    assert.equal((await listVerifiedMembers({ search: '%' }, pool)).total, 0)

    // A new unsubscribe takes the address off the list.
    const before = (await listVerifiedMembers({ search: domain }, pool)).total
    const out = await unsubscribeFromConstituency({
      address: addr(4),
      source: 'one_click_header',
      method: 'test',
    })
    assert.equal(out.verifiedListRemoved, true)
    const after4 = await listVerifiedMembers(
      { status: 'removed', search: addr(4) },
      pool,
    )
    assert.equal(after4.items[0].removalKind, 'unsubscribed')
    assert.equal(after4.items[0].removalSource, 'one_click_header')
    assert.equal(
      (await listVerifiedMembers({ search: domain }, pool)).total,
      before - 1,
    )

    // Choosing to stay a member afterwards puts an unsubscribe back, but never
    // a leaving request.
    await restoreUnsubscribedToVerifiedList(pool, addr(4))
    assert.equal(
      (await listVerifiedMembers({ search: addr(4) }, pool)).total,
      1,
    )
    await restoreUnsubscribedToVerifiedList(pool, addr(3))
    assert.equal(
      (await listVerifiedMembers({ status: 'removed', search: addr(3) }, pool))
        .items[0].removalKind,
      'leaving_request',
    )

    // Asking to stop email but stay a member keeps the address on the list.
    const kept = await unsubscribeFromConstituency({
      address: addr(5),
      source: 'unsubscribe_page',
      keepMembership: true,
    })
    assert.equal(kept.verifiedListRemoved, false)
    assert.equal(
      (await listVerifiedMembers({ search: addr(5) }, pool)).total,
      1,
    )
    // An address that was never on the list is simply not changed.
    const stranger = await unsubscribeFromConstituency({
      address: addr(99),
      source: 'contact_inbox',
    })
    assert.equal(stranger.verifiedListRemoved, false)
  },
)
