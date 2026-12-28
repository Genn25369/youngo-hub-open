import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { testDatabaseUrl } from '../scripts/ci/runtime.mjs'
import { getPool } from '../server/lib/db.js'
import { createApp } from '../server/app.js'
import {
  constituencyUnsubscribeFor,
  unsubscribeFromConstituency,
} from '../server/lib/constituencyUnsubscribe.js'

const skip = !process.env.TEST_DATABASE_URL && 'TEST_DATABASE_URL is not set'
const accountIds = []
const addressKeys = []
let pool
let server
let origin
const previous = {}

async function insertAccount({ email, role = 'member' }) {
  const id = randomUUID()
  accountIds.push(id)
  addressKeys.push(email)
  await pool.query(
    `INSERT INTO hub_accounts(
       id, email, password_hash, password_salt, name, entity_type,
       membership_track, country, membership_policy_version, role,
       member_status, hub_access_status, membership_status,
       constituency_work_status, email_verified_at
     ) VALUES ($1,$2,'unused','unused','Synthetic unsubscriber','individual',
       'network','Kenya','test',$3,'verified','active','active',NULL,now())`,
    [id, email, role],
  )
  await pool.query(
    `INSERT INTO wg_workspace_progress(account_id, wg_slug, status, role_in_wg)
     VALUES ($1,'oceans','active',$2)`,
    [id, role === 'wg_contact' ? 'contact' : 'member'],
  )
  return id
}

async function linkFor(address) {
  const link = await constituencyUnsubscribeFor(pool, address)
  return link
}

before(async () => {
  if (!process.env.TEST_DATABASE_URL) return
  process.env.DATABASE_URL = testDatabaseUrl()
  for (const key of ['EMAIL_UNSUBSCRIBE_SECRET', 'APP_ORIGIN'])
    previous[key] = process.env[key]
  process.env.EMAIL_UNSUBSCRIBE_SECRET = 'synthetic-unsubscribe-secret'
  process.env.APP_ORIGIN = 'https://hub.example.invalid'
  pool = getPool()
  const ready = await pool.query(
    `SELECT to_regclass('public.mail_unsubscribe_register') AS name`,
  )
  if (!ready.rows[0].name)
    throw new Error('Migrate TEST_DATABASE_URL (064) before this test.')
  const app = createApp({ env: { ...process.env, NODE_ENV: 'test' } })
  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  origin = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  if (!pool) return
  await pool.query(
    'DELETE FROM mail_unsubscribe_register WHERE address_key = ANY($1::text[])',
    [addressKeys],
  )
  await pool.query(
    'DELETE FROM mail_external_suppressions WHERE address_key = ANY($1::text[])',
    [addressKeys],
  )
  await pool.query(
    'DELETE FROM mail_external_destinations WHERE address_key = ANY($1::text[])',
    [addressKeys],
  )
  if (accountIds.length)
    await pool.query('DELETE FROM hub_accounts WHERE id = ANY($1::uuid[])', [
      accountIds,
    ])
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

function local(url) {
  return url.replace('https://hub.example.invalid', origin)
}

test(
  'sender link carries RFC 8058 headers and a plain visit changes nothing',
  { skip },
  async () => {
    const address = `visit-${randomUUID()}@example.net`
    const id = await insertAccount({ email: address })
    const link = await linkFor(address)
    assert.match(
      link.headers['List-Unsubscribe'],
      /^<https:\/\/hub\.example\.invalid\/api\/notifications\/unsubscribe\?token=/,
    )
    assert.equal(
      link.headers['List-Unsubscribe-Post'],
      'List-Unsubscribe=One-Click',
    )
    assert.equal(link.url.includes(address), false)
    const page = await fetch(local(link.url))
    const html = await page.text()
    assert.equal(page.status, 200)
    assert.equal(html.includes(address), false)
    assert.match(html, /Stop emails, keep my membership/)
    const row = await pool.query(
      'SELECT membership_status FROM hub_accounts WHERE id = $1',
      [id],
    )
    assert.equal(row.rows[0].membership_status, 'active')
    const supp = await pool.query(
      'SELECT 1 FROM mail_external_suppressions WHERE address_key = $1',
      [address],
    )
    assert.equal(supp.rowCount, 0)
  },
)

test(
  'one-click POST suppresses, removes membership reversibly, and keep restores it',
  { skip },
  async () => {
    const address = `oneclick-${randomUUID()}@example.net`
    const id = await insertAccount({ email: address })
    const link = await linkFor(address)
    const res = await fetch(local(link.url), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    })
    assert.equal(res.status, 200)
    const acct = (
      await pool.query(
        'SELECT membership_status, hub_access_status, membership_end_reason FROM hub_accounts WHERE id = $1',
        [id],
      )
    ).rows[0]
    assert.equal(acct.membership_status, 'terminated')
    assert.equal(acct.hub_access_status, 'suspended')
    assert.match(acct.membership_end_reason, /unsubscribed/)
    const wg = await pool.query(
      'SELECT 1 FROM wg_workspace_progress WHERE account_id = $1',
      [id],
    )
    assert.equal(wg.rowCount, 0)
    const supp = await pool.query(
      `SELECT scope FROM mail_external_suppressions WHERE address_key = $1`,
      [address],
    )
    assert.equal(supp.rows[0].scope, 'global')
    const reg = await pool.query(
      `SELECT source, membership_action FROM mail_unsubscribe_register WHERE address_key = $1`,
      [address],
    )
    assert.deepEqual(reg.rows[0], {
      source: 'one_click_header',
      membership_action: 'removed',
    })
    const again = await (await fetch(local(link.url))).text()
    assert.match(again, /already unsubscribed/)
    const keep = await fetch(local(link.url), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'action=keep',
    })
    assert.match(await keep.text(), /membership is back/)
    const restored = (
      await pool.query(
        'SELECT membership_status, hub_access_status FROM hub_accounts WHERE id = $1',
        [id],
      )
    ).rows[0]
    assert.deepEqual(restored, {
      membership_status: 'active',
      hub_access_status: 'active',
    })
    const wgBack = await pool.query(
      'SELECT status FROM wg_workspace_progress WHERE account_id = $1',
      [id],
    )
    assert.equal(wgBack.rows[0].status, 'active')
    const stillSuppressed = await pool.query(
      'SELECT 1 FROM mail_external_suppressions WHERE address_key = $1',
      [address],
    )
    assert.equal(stillSuppressed.rowCount, 1)
  },
)

test(
  'role holders and keep-membership choices are suppressed but not removed',
  { skip },
  async () => {
    const contactAddress = `contact-${randomUUID()}@example.net`
    const contactId = await insertAccount({
      email: contactAddress,
      role: 'wg_contact',
    })
    const held = await unsubscribeFromConstituency({
      address: contactAddress,
      source: 'contact_inbox',
    })
    assert.equal(held.action, 'held_role_holder')
    const contact = (
      await pool.query(
        'SELECT membership_status FROM hub_accounts WHERE id=$1',
        [contactId],
      )
    ).rows[0]
    assert.equal(contact.membership_status, 'active')

    const memberAddress = `keep-${randomUUID()}@example.net`
    const memberId = await insertAccount({ email: memberAddress })
    const link = await linkFor(memberAddress)
    const res = await fetch(local(link.url), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'action=unsubscribe_keep',
    })
    assert.match(await res.text(), /unchanged/)
    const member = (
      await pool.query(
        'SELECT membership_status FROM hub_accounts WHERE id=$1',
        [memberId],
      )
    ).rows[0]
    assert.equal(member.membership_status, 'active')

    const listOnly = `list-${randomUUID()}@example.net`
    addressKeys.push(listOnly)
    const none = await unsubscribeFromConstituency({
      address: listOnly,
      source: 'contact_inbox',
    })
    assert.equal(none.action, 'no_hub_account')
  },
)

test('tampered constituency token is refused', { skip }, async () => {
  const address = `tamper-${randomUUID()}@example.net`
  addressKeys.push(address)
  const link = await linkFor(address)
  const bad = link.url.replace(/.(?=$)/, (c) => (c === 'a' ? 'b' : 'a'))
  const res = await fetch(local(bad), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'List-Unsubscribe=One-Click',
  })
  assert.equal(res.status, 400)
})
