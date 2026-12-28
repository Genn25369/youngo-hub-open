import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { before, after, test } from 'node:test'
import { startTestHub } from '../../scripts/ci/runtime.mjs'

let hub, member, pending

before(async () => {
  hub = await startTestHub()
  member = await hub.login('member')
  pending = await hub.login('pending')
})

after(async () => {
  if (hub) await hub.close()
})

test('anonymous visitors cannot read the policy library', async () => {
  for (const p of ['/api/member/policies', '/api/member/policies?group=coy']) {
    const { response, data } = await hub.request(p)
    assert.equal(response.status, 401, p)
    const text = JSON.stringify(data)
    assert.ok(!text.includes('Code of Conduct'), 'no policy titles leak')
    assert.ok(!text.includes('docs.google.com'), 'no Drive links leak')
  }
})

test('signed-in members get the full library, including before verification', async () => {
  for (const cookie of [member, pending]) {
    const { response, data } = await hub.request('/api/member/policies', {
      cookie,
    })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(data.items.length, 27)
    assert.ok(data.categories.length && data.types.length && data.years.length)
  }
})

test('group policies are returned for signed-in members only', async () => {
  const { response, data } = await hub.request(
    '/api/member/policies?group=coy',
    { cookie: member },
  )
  assert.equal(response.status, 200)
  assert.equal(data.items.length, 7)
  assert.equal(data.items[0].id, 'lcoy-policy')
})

test('the public JavaScript bundle does not contain the library data', () => {
  const dir = new URL('../../dist/assets/', import.meta.url)
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'))
  for (const f of files) {
    const text = readFileSync(path.join(dir.pathname, f), 'utf8')
    assert.ok(
      !text.includes('Safeguards for engaging children'),
      f + ' leaks a library summary',
    )
    assert.ok(
      !text.includes('1Example000000000000000000000000000000000057'),
      f + ' leaks a translation link',
    )
    assert.ok(
      !text.includes('Mediation and arbitration between members'),
      f + ' leaks policy page details',
    )
  }
})
