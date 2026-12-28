import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { resolveConfig } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))

test('a release build uses production React even when NODE_ENV is test', async () => {
  const before = process.env.NODE_ENV
  try {
    process.env.NODE_ENV = 'test'
    const build = await resolveConfig({ root }, 'build', 'production')
    assert.equal(build.isProduction, true)

    // The development server and other build modes keep their own setting.
    process.env.NODE_ENV = 'development'
    const serve = await resolveConfig({ root }, 'serve', 'development')
    assert.equal(serve.isProduction, false)
  } finally {
    if (before === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = before
  }
})
