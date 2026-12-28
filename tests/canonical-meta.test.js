import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from '../server/app.js'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

function startApp() {
  const app = createApp({ env: { NODE_ENV: 'test' }, dist: root })
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({
        origin: `http://127.0.0.1:${server.address().port}`,
        close: () =>
          new Promise((done) => {
            server.closeAllConnections?.()
            server.close(done)
          }),
      })
    })
  })
}

test('canonical and og:url follow the public route', async (t) => {
  const { origin, close } = await startApp()
  t.after(() => close())

  const home = await (await fetch(`${origin}/`)).text()
  assert.match(
    home,
    /<link rel="canonical" href="https:\/\/youngohub\.org\/"\s*\/>/,
  )
  assert.match(
    home,
    /<meta property="og:url" content="https:\/\/youngohub\.org\/"\s*\/>/,
  )

  const about = await (await fetch(`${origin}/about`)).text()
  assert.match(
    about,
    /<link rel="canonical" href="https:\/\/youngohub\.org\/about"\s*\/>/,
  )
  assert.match(
    about,
    /<meta property="og:url" content="https:\/\/youngohub\.org\/about"\s*\/>/,
  )
  assert.equal(about.includes('href="https://youngohub.org/"'), false)

  const groups = await (await fetch(`${origin}/groups`)).text()
  assert.equal(groups.includes('rel="canonical"'), false)
  assert.equal(groups.includes('property="og:url"'), false)
})
