import { readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const projectRoot = fileURLToPath(new URL('../../', import.meta.url))
const suites = {
  unit: { directory: 'tests', suffix: '.test.js', typescript: true },
  http: {
    directory: 'tests/integration',
    suffix: '.test.mjs',
    typescript: true,
  },
  browser: {
    directory: 'tests/browser',
    suffix: '.test.mjs',
    typescript: false,
  },
}

// Node 20 on Windows does not expand CLI globs. Pass actual file paths on every
// platform so the same suite runs throughout the supported runtime matrix.
export function runTests(suite, { root = projectRoot, quiet = false } = {}) {
  if (!Object.hasOwn(suites, suite)) throw new Error('Unknown test suite.')
  const { directory, suffix, typescript } = suites[suite]
  const files = readdirSync(path.join(root, directory), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(suffix))
    .map((entry) => path.join(directory, entry.name))
    .sort()
  if (!files.length)
    throw new Error('The selected test suite contains no tests.')
  const env = { ...process.env }
  // A nested invocation is a new suite, not a child of Node's current worker.
  delete env.NODE_TEST_CONTEXT
  const result = spawnSync(
    process.execPath,
    [
      ...(typescript ? ['--import', 'tsx'] : []),
      '--test',
      '--test-concurrency=1',
      ...files,
    ],
    {
      cwd: root,
      env,
      windowsHide: true,
      stdio: quiet ? 'pipe' : 'inherit',
    },
  )
  if (result.error)
    throw new Error('The test runner could not start.', { cause: result.error })
  return result.status ?? 1
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    process.exitCode = runTests(process.argv[2])
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
