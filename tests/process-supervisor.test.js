import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { startHubProcesses } from '../server/process.js'

const production = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://localhost/youngo_test',
  APP_ORIGIN: 'https://example.invalid',
  SMTP_HOST: 'smtp.example.invalid',
  EMAIL_FROM: 'test@example.invalid',
  EMAIL_UNSUBSCRIBE_SECRET: 'synthetic-unsubscribe',
  EMAIL_WEBHOOK_SECRET: 'synthetic-webhook',
}
function harness(env) {
  const host = new EventEmitter()
  host.execPath = process.execPath
  host.exit = () => {}
  const launches = []
  const supervisor = startHubProcesses({
    env,
    host,
    spawnChild(node, args, options) {
      const child = new EventEmitter()
      child.signals = []
      child.kill = (signal) => child.signals.push(signal)
      launches.push({ node, args, options, child })
      return child
    },
  })
  return { host, launches, ...supervisor }
}

test('production launcher keeps the API available when email is disabled or not enabled', () => {
  for (const enabled of ['false', undefined]) {
    const app = harness({ ...production, EMAIL_ENABLED: enabled })
    assert.equal(app.launches.length, 1)
    assert.equal(app.launches[0].args.at(-1), 'server/index.js')
    assert.equal(app.launches[0].options.env.EMAIL_ENABLED, enabled)
    assert.equal(app.host.exitCode, undefined)
    app.shutdown()
  }
})

test('configured email starts a supervised API and worker, while invalid configuration starts neither', () => {
  const app = harness({ ...production, EMAIL_ENABLED: 'true' })
  assert.deepEqual(
    app.launches.map((launch) => launch.args.at(-1)),
    ['server/index.js', 'server/worker.js'],
  )
  app.shutdown()
  let launched = false
  assert.throws(
    () =>
      startHubProcesses({
        env: { ...production, EMAIL_ENABLED: 'true', SMTP_HOST: '' },
        spawnChild() {
          launched = true
        },
      }),
    /Missing required email/,
  )
  assert.equal(launched, false)
})

test('unexpected API or worker termination and spawn errors fail the launcher and stop peers', () => {
  for (const index of [0, 1]) {
    for (const event of ['exit', 'error']) {
      const app = harness({ ...production, EMAIL_ENABLED: 'true' })
      app.children[index].emit(
        event,
        event === 'error' ? new Error('synthetic spawn failure') : 0,
      )
      assert.equal(app.host.exitCode, 1)
      for (const child of app.children)
        assert.deepEqual(child.signals, ['SIGTERM'])
      app.children[1 - index].emit('exit', 0)
      assert.equal(app.host.exitCode, 1)
      for (const child of app.children) assert.equal(child.signals.length, 1)
    }
  }
})

test('operator shutdown remains successful when children exit during teardown', () => {
  for (const signal of ['SIGTERM', 'SIGINT']) {
    const app = harness({ ...production, EMAIL_ENABLED: 'true' })
    app.host.emit(signal)
    for (const child of app.children) child.emit('exit', null, signal)
    assert.equal(app.host.exitCode, 0)
    for (const child of app.children)
      assert.deepEqual(child.signals, ['SIGTERM'])
  }
})
