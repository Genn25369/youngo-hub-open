import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

test('negotiation fixture override is available to tests and ignored in production', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'hub-negotiation-fixture-'))
  try {
    const fixture = JSON.parse(
      readFileSync(
        new URL('./fixtures/negotiation-s0.json', import.meta.url),
        'utf8',
      ),
    )
    fixture.tracks[0].topic = 'Synthetic test override sentinel'
    const target = path.join(root, 'fixture.json')
    writeFileSync(target, JSON.stringify(fixture))
    const module = new URL('../server/lib/negotiations.js', import.meta.url)
      .href
    const code = `const {listPublicTracks}=await import(${JSON.stringify(module)});console.log(JSON.stringify(await listPublicTracks()));`
    for (const runtime of ['test', 'production']) {
      const env = {
        ...process.env,
        DATABASE_URL: '',
        NODE_ENV: runtime,
        NEGOTIATION_TEST_FIXTURE: pathToFileURL(target).href,
      }
      delete env.NODE_TEST_CONTEXT
      const result = spawnSync(
        process.execPath,
        ['--input-type=module', '-e', code],
        { env, encoding: 'utf8', windowsHide: true },
      )
      assert.equal(result.status, 0)
      assert.equal(
        result.stdout.includes('Synthetic test override sentinel'),
        runtime === 'test',
      )
    }
  } finally {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()))
    assert.ok(path.basename(root).startsWith('hub-negotiation-fixture-'))
    rmSync(root, { recursive: true, force: true })
  }
})
