import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import express from 'express'
import {
  ACTION_NAMES,
  NOT_FOUND_PAGE,
  PAGE_LABELS,
  pageKey,
} from '../shared/usage.js'
import {
  actionName,
  countActions,
  isPage,
  usageEnabled,
} from '../server/lib/usage.js'
import { reportView } from '../src/lib/usage.js'

test('every route in the app has a usage page', () => {
  const source = readFileSync(
    new URL('../src/App.jsx', import.meta.url),
    'utf8',
  )
  const routes = source.slice(source.indexOf('const ROUTES = ['))
  const patterns = [...routes.matchAll(/^ {2}\[\/(.+)\/, \w+\],$/gm)].map(
    (match) => match[1],
  )
  const listed = routes.slice(0, routes.indexOf('\n]')).split('[/^').length - 1
  assert.equal(patterns.length, listed, 'every route must be read')
  for (const pattern of patterns) {
    const sample = pattern
      .replace(/^\^|\$$/g, '')
      .replaceAll('\\/?', '')
      .replace(/\(\?:(.*)\)\?$/, '')
      .replaceAll('([^/]+)', 'private-slug')
      .replaceAll('(.+)', 'private-slug')
      .replaceAll('\\/', '/')
    assert.match(sample, new RegExp(pattern), `bad sample for ${pattern}`)
    assert.notEqual(pageKey(sample), NOT_FOUND_PAGE, `${sample} has no page`)
  }
})

test('page keys never carry what is in the address', () => {
  assert.equal(pageKey('/groups/finance'), 'group')
  assert.equal(pageKey('/calendar/private-call'), 'event')
  assert.equal(pageKey('/no/such/page'), NOT_FOUND_PAGE)
  assert.equal(pageKey('/intelligence'), null)
  for (const key of Object.keys(PAGE_LABELS)) assert.match(key, /^[a-z0-9-]+$/)
})

test('only known page keys are accepted', () => {
  assert.equal(isPage('home'), true)
  for (const page of ['/groups/finance', 'constructor', '', null, ['home']])
    assert.equal(isPage(page), false)
})

test('counting is off unless it is turned on and has a database', () => {
  assert.equal(usageEnabled({}), false)
  assert.equal(usageEnabled({ USAGE_INSIGHTS_ENABLED: '1' }), false)
})

test('actions are named by route pattern, for signed-in browsers only', async (t) => {
  const names = []
  const app = express()
  const member = express.Router()
  member.post('/workspace/:wg/join', (req, res) => res.json({}))
  member.get('/workspace/:wg/join', (req, res) => res.json({}))
  member.post('/usage/view', (req, res) => res.json({}))
  app.use((req, res, next) => {
    res.on('finish', () => names.push(actionName(req)))
    next()
  })
  app.use('/api/member', member)
  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api/member`
  const cookie = 'youngo_session=synthetic'
  const send = (path, headers, method = 'POST') =>
    fetch(base + path, { method, headers }).then((r) => r.text())
  await send('/workspace/private-slug/join', { cookie })
  await send('/workspace/private-slug/join', {})
  await send('/workspace/private-slug/join', {
    cookie,
    authorization: 'Bearer x',
  })
  await send('/workspace/private-slug/join', { cookie }, 'GET')
  await send('/usage/view', { cookie })
  await send('/missing', { cookie })
  assert.deepEqual(names, [
    'POST /member/workspace/:wg/join',
    null,
    null,
    null,
    null,
    null,
  ])
})

test('the action counter does nothing while counting is off', () => {
  let listened = false
  let passed = false
  countActions({ enabled: () => false })(
    { method: 'POST' },
    { on: () => (listened = true) },
    () => (passed = true),
  )
  assert.equal(passed, true)
  assert.equal(listened, false)
})

test('every labelled action is a real route', () => {
  const root = new URL('../server/routes/', import.meta.url)
  const source = readdirSync(root, { recursive: true })
    .filter((file) => file.endsWith('.js'))
    .map((file) =>
      readFileSync(new URL(file.replaceAll('\\', '/'), root), 'utf8'),
    )
    .join('\n')
  for (const name of ACTION_NAMES) {
    const [method, route] = name.split(' ')
    const path = route.replace(
      /^\/(auth|member|push|intelligence|negotiations)(?=\/)/,
      '',
    )
    const pattern = new RegExp(
      `\\.${method.toLowerCase()}\\(\\s*'${path.replace(/[/:-]/g, '\\$&')}'`,
    )
    assert.match(source, pattern, `${name} is not a route`)
  }
})

test('the browser sends a page key only, and stops when counting is off', async () => {
  const sent = []
  const post = async (path, body) => {
    sent.push([path, body])
    return { enabled: false }
  }
  await reportView('/intelligence', post)
  await reportView('/groups/finance?token=private', post)
  await reportView('/calendar', post)
  assert.deepEqual(sent, [['/member/usage/view', { page: 'group' }]])
})
