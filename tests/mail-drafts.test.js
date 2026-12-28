import test from 'node:test'
import assert from 'node:assert/strict'
import { WORKING_GROUP_SLUGS } from '../shared/workingGroups.js'
import { assertMailScope, mailReach } from '../shared/mailDesk.js'

const ace = {
  kind: 'wg_contact',
  wgSlug: 'ace',
  status: 'active',
}

test('a thematic contact point can write only to their group', () => {
  const reach = mailReach({
    role: 'wg_contact',
    claims: [ace],
  })
  assert.equal(reach.everyone, false)
  assert.deepEqual(reach.wgSlugs, ['ace'])
  assert.throws(
    () => assertMailScope(reach, { type: 'constituency' }, WORKING_GROUP_SLUGS),
    (error) => error.code === 'scope_forbidden',
  )
  assert.deepEqual(
    assertMailScope(
      reach,
      { type: 'working_group', wgSlug: 'ace' },
      WORKING_GROUP_SLUGS,
    ),
    { type: 'working_group', wgSlug: 'ace' },
  )
  assert.throws(
    () =>
      assertMailScope(
        reach,
        { type: 'working_group', wgSlug: 'oceans' },
        WORKING_GROUP_SLUGS,
      ),
    (error) => error.code === 'scope_forbidden',
  )
})

test('a focal point and an operational liaison can address the constituency', () => {
  const focal = mailReach({
    role: 'focal_point',
    claims: [{ kind: 'focal_point', status: 'active' }],
  })
  assert.equal(focal.everyone, true)
  assert.equal(
    assertMailScope(focal, { type: 'constituency' }, WORKING_GROUP_SLUGS).type,
    'constituency',
  )
  const liaison = mailReach({
    role: 'member',
    operationalLiaison: true,
  })
  assert.equal(liaison.everyone, true)
  assert.equal(liaison.canDraft, true)
})

test('individual mail names specific accounts and stays inside the mandate shape', () => {
  const reach = mailReach({ role: 'wg_contact', claims: [ace] })
  const person = '22222222-2222-4222-8222-222222222222'
  assert.deepEqual(
    assertMailScope(
      reach,
      { type: 'individual', accountIds: [person, person] },
      WORKING_GROUP_SLUGS,
    ).accountIds,
    [person],
  )
  assert.throws(
    () =>
      assertMailScope(
        reach,
        { type: 'individual', accountIds: ['not-a-person'] },
        WORKING_GROUP_SLUGS,
      ),
    (error) => error.code === 'validation',
  )
  const focal = mailReach({
    role: 'focal_point',
    claims: [{ kind: 'focal_point', status: 'active' }],
  })
  assert.equal(
    assertMailScope(
      focal,
      { type: 'individual', accountIds: [person] },
      WORKING_GROUP_SLUGS,
    ).type,
    'individual',
  )
})

test('a pending mandate cannot draft', () => {
  const reach = mailReach({
    role: 'wg_contact',
    claims: [{ ...ace, status: 'pending_email' }],
  })
  assert.equal(reach.canDraft, false)
  assert.deepEqual(reach.wgSlugs, [])
})

test('external sending is a separate capability and is not inferred from reach', () => {
  const focal = mailReach({
    role: 'focal_point',
    claims: [{ kind: 'focal_point', status: 'active' }],
  })
  const liaison = mailReach({ role: 'member', operationalLiaison: true })
  const contact = mailReach({ role: 'wg_contact', claims: [ace] })
  assert.equal(focal.everyone, true)
  assert.equal(focal.canSendExternal, false)
  assert.equal(liaison.everyone, true)
  assert.equal(liaison.canSendExternal, false)
  assert.equal(contact.canSendExternal, false)
  assert.equal(
    mailReach({ role: 'admin', externalSend: true }).canSendExternal,
    true,
  )
  assert.equal(
    mailReach({
      role: 'wg_contact',
      claims: [{ ...ace, status: 'pending_email' }],
      externalSend: true,
    }).canSendExternal,
    false,
  )
})
