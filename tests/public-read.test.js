import test from 'node:test'
import assert from 'node:assert/strict'
import { createPublicReadDeduper } from '../src/lib/publicRead.js'

test('public pilot deduplicates only concurrent allowed reads and never retains results', async () => {
  let calls = 0,
    release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const read = createPublicReadDeduper(async () => {
    calls++
    await gate
    return { revision: calls }
  })
  const first = read('/pages/faq'),
    second = read('/pages/faq')
  assert.equal(first, second)
  release()
  await first
  assert.equal(calls, 1)
  await read('/pages/faq')
  assert.equal(calls, 2)
  for (const path of [
    '/auth/me',
    '/member/course',
    '/pages/faq?account=private',
    '/intelligence/query',
  ])
    await assert.rejects(read(path), /outside/)
  assert.equal(calls, 2)
  assert.deepEqual(await read('/representation'), { revision: 3 })
  assert.deepEqual(await read('/representation/energy-cp'), { revision: 4 })
  await assert.rejects(
    read('/representation/energy-cp?account=private'),
    /outside/,
  )
})

test('failed public pilot reads are retried rather than retained', async () => {
  let calls = 0
  const read = createPublicReadDeduper(() => {
    if (++calls === 1) throw new Error('Synthetic outage')
    return 'recovered'
  })
  await assert.rejects(read('/pages/contact'), /outage/)
  assert.equal(await read('/pages/contact'), 'recovered')
})
