import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createErrorMonitor,
  errorMonitoringEvent,
} from '../server/lib/errorMonitoring.js'
import { createApp } from '../server/app.js'

test('monitoring constructs bounded labels without credentials or member/query content', () => {
  const secret = 'synthetic-secret-private-query'
  const event = errorMonitoringEvent(
    {
      message: secret,
      stack: secret,
      sql: secret,
      headers: { authorization: secret },
    },
    {
      method: 'POST',
      path: `/api/intelligence/${secret}`,
      url: secret,
      headers: { cookie: secret },
      body: {
        query: secret,
        guardian: secret,
        password: secret,
        email: secret,
      },
      account: { name: secret },
      requestId: secret,
    },
  )
  assert.deepEqual(event, {
    event: 'hub_error',
    category: 'intelligence',
    method: 'POST',
    status: 500,
    kind: 'unexpected',
  })
  assert.equal(JSON.stringify(event).includes(secret), false)
  let count = 0
  createErrorMonitor({ sink: () => count++ })(new Error(secret), {})
  assert.equal(count, 0)
  assert.doesNotThrow(() =>
    createErrorMonitor({
      enabled: true,
      sink: () => {
        throw new Error(secret)
      },
    })(new Error(secret), {}),
  )
})

test('opt-in HTTP monitoring emits sanitized parse failures without changing error responses', async (t) => {
  const events = []
  const server = createApp({
    env: { ERROR_MONITORING: '1' },
    errorSink: (event) => events.push(event),
  }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const response = await fetch(
    `http://127.0.0.1:${server.address().port}/api/intelligence/query`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'synthetic-secret',
      },
      body: '{"private-query":"synthetic-secret"',
    },
  )
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error.code, 'invalid_json')
  assert.deepEqual(events, [
    {
      event: 'hub_error',
      category: 'intelligence',
      method: 'POST',
      status: 400,
      kind: 'invalid_json',
    },
  ])
})

test('unexpected errors name their code location and database code, never the message', () => {
  const secret = 'member@example.org'
  const error = Object.assign(new Error(secret), {
    code: '23505',
    stack: `Error: ${secret}\n    at query (/srv/hub/node_modules/pg/client.js:10:5)\n    at save (file:///srv/hub/server/lib/feed.js:42:7)`,
  })
  const event = errorMonitoringEvent(error, {
    method: 'GET',
    path: '/api/feed',
  })
  assert.equal(event.code, '23505')
  assert.equal(event.at, 'server/lib/feed.js:42')
  assert.equal(JSON.stringify(event).includes(secret), false)
  assert.equal(
    'code' in errorMonitoringEvent({ code: secret, stack: secret }, {}),
    false,
  )
})

test('monitoring is on in production unless switched off', async (t) => {
  for (const [env, expected] of [
    [{ NODE_ENV: 'production' }, 1],
    [{ NODE_ENV: 'production', ERROR_MONITORING: '0' }, 0],
    [{ NODE_ENV: 'test' }, 0],
  ]) {
    const events = []
    const server = createApp({
      env,
      errorSink: (event) => events.push(event),
    }).listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    t.after(() => new Promise((resolve) => server.close(resolve)))
    await fetch(`http://127.0.0.1:${server.address().port}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
    })
    assert.equal(events.length, expected, JSON.stringify(env))
  }
})
