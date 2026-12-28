import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('Decisions page lists the adopted FP Mandate and EPG DMP decisions as two entries', async () => {
  const page = await read('src/features/platform/Platform.tsx')
  assert.match(page, /<ReformDecisions \/>/)
  const list = await read('src/features/platform/ReformDecisions.tsx')
  assert.match(list, /Global Focal Point Mandate \(2026 reform\)/)
  assert.match(list, /EPG 2026 reforms/)
  assert.equal(list.split("\n    status: 'Adopted',").length - 1, 2)
  assert.doesNotMatch(list, /status: 'Pending'/)
  assert.equal(
    list.split('Adopted via DMP, 24 December 2026 02:00 UTC').length - 1,
    2,
  )
  assert.match(list, /Example0000000000000000000000000000000000047/)
  assert.match(list, /Example0000000000000000000000000000000000048/)
})
