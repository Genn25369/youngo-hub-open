import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateRuntimeConfig } from './lib/config.js'
import { workerConfigured } from './lib/notifications/config.js'

export function startHubProcesses({
  env = process.env,
  spawnChild = spawn,
  host = process,
} = {}) {
  validateRuntimeConfig(env)
  const entrypoints = ['server/index.js']
  // The worker also drives device alerts, so it no longer depends on SMTP.
  if (workerConfigured(env)) entrypoints.push('server/worker.js')
  const children = entrypoints.map((entrypoint) =>
    spawnChild(host.execPath, ['--import', 'tsx', entrypoint], {
      env,
      stdio: 'inherit',
      windowsHide: true,
    }),
  )

  let shuttingDown = false
  function shutdown(code = 0) {
    if (shuttingDown) return
    shuttingDown = true
    host.exitCode = code
    for (const child of children) child.kill('SIGTERM')
    setTimeout(() => host.exit(code), 500).unref()
  }

  for (const child of children) {
    // A required long-running child exiting, even with code 0, is a failure.
    child.on('exit', () => shutdown(1))
    child.on('error', () => shutdown(1))
  }

  host.on('SIGTERM', () => shutdown(0))
  host.on('SIGINT', () => shutdown(0))
  return { children, shutdown }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  startHubProcesses()
}
