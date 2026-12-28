import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createApp } from '../server/app.js'
import { isLoadError } from '../src/lib/loadError.js'

test('a built file removed by a release is a 404, not the app page', async (t) => {
  const dist = await mkdtemp(path.join(tmpdir(), 'hub-dist-'))
  await mkdir(path.join(dist, 'assets'))
  await writeFile(path.join(dist, 'index.html'), '<!doctype html><p>app</p>')
  await writeFile(path.join(dist, 'assets/Home-new.js'), 'export {}')
  const server = createApp({ env: { NODE_ENV: 'test' }, dist }).listen(
    0,
    '127.0.0.1',
  )
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await rm(dist, { recursive: true })
  })
  const get = (url) => fetch(`http://127.0.0.1:${server.address().port}${url}`)

  const gone = await get('/assets/Home-old.js')
  assert.equal(gone.status, 404)
  assert.match(gone.headers.get('content-type'), /^text\/plain/)
  assert.equal(gone.headers.get('cache-control'), 'no-store')

  const current = await get('/assets/Home-new.js')
  assert.equal(current.status, 200)
  assert.match(current.headers.get('content-type'), /javascript/)

  const page = await get('/calendar')
  assert.equal(page.status, 200)
  assert.match(await page.text(), /app/)
})

test('failed page downloads are recognised in every browser', () => {
  for (const message of [
    'Failed to fetch dynamically imported module: https://hub.example/a.js',
    'error loading dynamically imported module: https://hub.example/a.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/a.css',
  ])
    assert.equal(isLoadError(new TypeError(message)), true, message)
  assert.equal(isLoadError(new TypeError('x is not a function')), false)
  assert.equal(isLoadError(null), false)
})
