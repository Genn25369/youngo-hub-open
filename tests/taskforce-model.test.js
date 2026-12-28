import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isTaskforceKey,
  joinedLabel,
  taskforceMembersCsv,
} from '../shared/taskforceModel.js'

test('taskforce keys are slugs', () => {
  assert.equal(isTaskforceKey('reforms-finance-resources'), true)
  assert.equal(isTaskforceKey('Bad Key'), false)
  assert.equal(isTaskforceKey('../x'), false)
})

test('joined label', () => {
  assert.equal(joinedLabel(0), '0 joined')
  assert.equal(joinedLabel(12), '12 joined')
})

test('CSV quotes and neutralises formulas', () => {
  const csv = taskforceMembersCsv([
    {
      campaign_key: 'c',
      taskforce_key: 't',
      taskforce_title: 'Finance, and resources',
      name: '=HYPERLINK("x")',
      email: 'a@example.invalid',
      country: null,
      status: 'joined',
      joined_at: '2026-12-18T00:00:00.000Z',
      left_at: null,
      source: 'hub_join',
    },
  ])
  const lines = csv.replace(/^\ufeff/, '').split('\r\n')
  assert.match(lines[1], /"Finance, and resources"/)
  assert.match(lines[1], /"'=HYPERLINK\(""x""\)"/)
})
