import assert from 'node:assert/strict'
import test from 'node:test'
import { queueActions } from '../src/features/content-workspace/contentForms.js'

const ME = 'acct-me'
const item = (status, createdBy = 'acct-other') => ({ status, createdBy })

test('review and publish actions need the matching permission and a different author', () => {
  const all = { canReview: true, canPublish: true }
  assert.equal(queueActions(item('in_review'), all, ME).reviewable, true)
  assert.equal(queueActions(item('approved'), all, ME).publishable, true)
  assert.equal(queueActions(item('in_review', ME), all, ME).reviewable, false)
  assert.equal(queueActions(item('approved', ME), all, ME).publishable, false)
  assert.equal(queueActions(item('in_review'), {}, ME).actionable, false)
  assert.equal(
    queueActions(item('approved'), { canReview: true }, ME).actionable,
    false,
  )
  assert.equal(
    queueActions(item('in_review'), { canPublish: true }, ME).actionable,
    false,
  )
})

test('own drafts need action only once changes were requested', () => {
  const none = {}
  assert.equal(queueActions(item('draft', ME), none, ME).editable, true)
  assert.equal(queueActions(item('draft', ME), none, ME).actionable, false)
  assert.equal(
    queueActions(item('changes_requested', ME), none, ME).actionable,
    true,
  )
  assert.equal(
    queueActions(item('changes_requested'), none, ME).actionable,
    false,
  )
})

test('authors can edit an item in review but not resubmit it', () => {
  const inReview = queueActions(item('in_review', ME), {}, ME)
  assert.equal(inReview.editable, true)
  assert.equal(inReview.submittable, false)
  assert.equal(inReview.actionable, false)
  assert.equal(queueActions(item('draft', ME), {}, ME).submittable, true)
  assert.equal(queueActions(item('in_review'), {}, ME).editable, false)
  assert.equal(queueActions(item('approved', ME), {}, ME).editable, false)
})
