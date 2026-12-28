import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runTests } from '../scripts/ci/run-tests.mjs'

test('portable test runner executes selected files and propagates failures', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'hub-runner-'))
  const directory = path.join(root, 'tests', 'browser')
  mkdirSync(directory, { recursive: true })
  try {
    writeFileSync(
      path.join(directory, 'passing.test.mjs'),
      "import {test} from 'node:test'; test('executed',()=>{});\n",
    )
    // A helper must not be executed as a test or imported accidentally.
    writeFileSync(
      path.join(directory, 'helper.mjs'),
      "throw new Error('Not a test');\n",
    )
    assert.equal(runTests('browser', { root, quiet: true }), 0)
    writeFileSync(
      path.join(directory, 'failing.test.mjs'),
      "import {test} from 'node:test'; test('fails',()=>{throw new Error('Synthetic failure')});\n",
    )
    assert.equal(runTests('browser', { root, quiet: true }), 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('portable test runner refuses unknown and empty suites', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'hub-runner-'))
  mkdirSync(path.join(root, 'tests', 'browser'), { recursive: true })
  try {
    assert.throws(() => runTests('../private', { root }), /Unknown/)
    assert.throws(() => runTests('browser', { root }), /no tests/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
