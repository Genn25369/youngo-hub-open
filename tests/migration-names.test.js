import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LEGACY_DUPLICATE_MIGRATIONS,
  checkMigrationNames,
  checkMigrations,
} from '../scripts/ci/check-migrations.mjs'

test('the checked-in migrations pass the naming check', () => {
  assert.deepEqual(checkMigrations(), [])
})

test('unique prefixes pass', () => {
  assert.deepEqual(
    checkMigrationNames(['001_init.sql', '002_users.sql', '010_more.sql']),
    [],
  )
})

test('a new migration reusing a prefix is rejected', () => {
  const errors = checkMigrationNames(['046_a.sql', '046_b.sql', '047_c.sql'])
  assert.equal(errors.length, 1)
  assert.match(errors[0], /046/)
})

test('a new file cannot join an allowlisted legacy duplicate prefix', () => {
  const errors = checkMigrationNames([
    ...LEGACY_DUPLICATE_MIGRATIONS,
    '042_new_thing.sql',
  ])
  assert.equal(errors.length, 1)
  assert.match(errors[0], /042_new_thing\.sql/)
})

test('the legacy duplicates alone are accepted', () => {
  assert.deepEqual(checkMigrationNames([...LEGACY_DUPLICATE_MIGRATIONS]), [])
})

test('malformed names are rejected', () => {
  assert.equal(
    checkMigrationNames(['47_short.sql', 'add-things.sql']).length,
    2,
  )
})
