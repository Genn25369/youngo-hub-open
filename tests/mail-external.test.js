import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { domainToASCII } from 'node:url'
import { WORKING_GROUP_SLUGS } from '../shared/workingGroups.js'
import { canonicalMailbox, parseMailboxList } from '../shared/mailAddress.js'
import { assertMailScope, mailReach } from '../shared/mailDesk.js'
import { deriveHubAuthority } from '../server/modules/authority/policy.ts'
import { externalMailEnabled } from '../server/lib/config.js'
import {
  nextDeliveryQueue,
  reviewContextHash,
} from '../server/lib/mailExternal.js'
import {
  createExternalUnsubscribeToken,
  createUnsubscribeToken,
  readUnsubscribeToken,
  verifyUnsubscribeToken,
} from '../server/lib/notifications/unsubscribe.js'

const authority = {
  teamRoles: [],
  wgAssignments: [],
  negotiationAssignments: [],
}
const person = '22222222-2222-4222-8222-222222222222'

test('mailbox keys keep plus tags and dots, fold case, and punycode domains', () => {
  assert.equal(
    canonicalMailbox('  A.B+Tag@Example.INVALID '),
    'a.b+tag@example.invalid',
  )
  assert.notEqual(
    canonicalMailbox('a.b@example.invalid'),
    canonicalMailbox('ab@example.invalid'),
  )
  assert.equal(
    canonicalMailbox('User@exämple.invalid'),
    `user@${domainToASCII('exämple.invalid')}`,
  )
  assert.equal(canonicalMailbox('üser@example.invalid'), null)
  assert.equal(canonicalMailbox('user@[127.0.0.1]'), null)
  assert.equal(canonicalMailbox('Ada <ada@example.invalid>'), null)
  assert.equal(
    canonicalMailbox('ada@example.invalid\r\nBcc: x@example.invalid'),
    null,
  )
  assert.equal(canonicalMailbox('ada@example.invalid\u2028bcc'), null)
})

test('pasted addresses split on commas, semicolons, and new lines', () => {
  const parsed = parseMailboxList(
    'A@Example.Invalid, b@example.invalid;c@example.invalid\nd@example.invalid',
  )
  assert.equal(parsed.invalid, 0)
  assert.deepEqual(parsed.keys, [
    'a@example.invalid',
    'b@example.invalid',
    'c@example.invalid',
    'd@example.invalid',
  ])
  assert.deepEqual(parseMailboxList(undefined), { keys: [], invalid: 0 })
  assert.equal(parseMailboxList('not an address').invalid, 1)
})

test('working-group and constituency scopes reject external addresses', () => {
  const admin = mailReach({ role: 'admin', externalSend: true })
  assert.throws(
    () =>
      assertMailScope(
        admin,
        {
          type: 'working_group',
          wgSlug: 'finance',
          externalEmails: ['a@example.invalid'],
        },
        WORKING_GROUP_SLUGS,
      ),
    (error) => error.code === 'validation',
  )
  assert.throws(
    () =>
      assertMailScope(
        admin,
        { type: 'constituency', externalEmails: ['a@example.invalid'] },
        WORKING_GROUP_SLUGS,
      ),
    (error) => error.code === 'validation',
  )
  assert.deepEqual(
    assertMailScope(
      mailReach({
        role: 'wg_contact',
        claims: [{ kind: 'wg_contact', wgSlug: 'ace', status: 'active' }],
      }),
      { type: 'working_group', wgSlug: 'ace' },
      WORKING_GROUP_SLUGS,
    ),
    { type: 'working_group', wgSlug: 'ace' },
  )
})

test('external addresses require the capability and the combined cap is not truncated', () => {
  const contact = mailReach({
    role: 'wg_contact',
    claims: [{ kind: 'wg_contact', wgSlug: 'ace', status: 'active' }],
  })
  assert.throws(
    () =>
      assertMailScope(
        contact,
        { type: 'individual', externalEmails: ['a@example.invalid'] },
        WORKING_GROUP_SLUGS,
      ),
    (error) => error.code === 'scope_forbidden',
  )
  const admin = mailReach({ role: 'admin', externalSend: true })
  const tooMany = Array.from(
    { length: 21 },
    (_, index) => `person-${index}@example.invalid`,
  )
  assert.throws(
    () =>
      assertMailScope(
        admin,
        { type: 'individual', externalEmails: tooMany },
        WORKING_GROUP_SLUGS,
      ),
    (error) =>
      error.code === 'validation' && error.message.includes('at most 20'),
  )
  assert.throws(
    () =>
      assertMailScope(
        admin,
        {
          type: 'individual',
          accountIds: Array.from(
            { length: 21 },
            (_, index) =>
              `22222222-2222-4222-8222-${String(index).padStart(12, '0')}`,
          ),
        },
        WORKING_GROUP_SLUGS,
      ),
    (error) =>
      error.code === 'validation' && error.message.includes('at most 20'),
  )
  assert.deepEqual(
    assertMailScope(
      admin,
      {
        type: 'individual',
        accountIds: [person, person],
        externalEmails: ['A@Example.Invalid'],
      },
      WORKING_GROUP_SLUGS,
    ).externalEmails,
    ['a@example.invalid'],
  )
})

test('mail.external.send is admin-only in the authority profile', () => {
  const admin = deriveHubAuthority({ role: 'admin', ...authority })
  const focal = deriveHubAuthority({ role: 'focal_point', ...authority })
  const contact = deriveHubAuthority({
    role: 'member',
    ...authority,
    wgAssignments: [{ wgSlug: 'finance', role: 'contact' }],
  })
  assert.equal(admin.capabilities.includes('mail.external.send'), true)
  assert.equal(focal.capabilities.includes('mail.external.send'), false)
  assert.equal(contact.capabilities.includes('mail.external.send'), false)
  assert.equal(focal.capabilities.includes('notifications.send'), false)
})

test('external sending stays off unless the flag is exactly true', () => {
  assert.equal(externalMailEnabled({}), false)
  assert.equal(
    externalMailEnabled({ MAIL_EXTERNAL_SEND_ENABLED: 'false' }),
    false,
  )
  assert.equal(
    externalMailEnabled({ MAIL_EXTERNAL_SEND_ENABLED: 'TRUE' }),
    true,
  )
})

test('delivery alternates member and external work', () => {
  assert.equal(nextDeliveryQueue(0), 'member')
  assert.equal(nextDeliveryQueue(1), 'external')
  assert.equal(nextDeliveryQueue(2), 'member')
})

test('a review hash changes when the flag or audience changes', () => {
  const base = {
    revision: 2,
    title: 'Synthetic title',
    message: '<p>Synthetic body</p>',
    actionUrl: null,
    scopeType: 'individual',
    wgSlug: null,
    accountIds: [person],
    external: ['a@example.invalid'],
    permitted: [
      { kind: 'external', addressKey: 'a@example.invalid' },
      { kind: 'account', accountId: person, typed: false },
    ],
    excluded: 1,
    from: 'hub@example.invalid',
    replyTo: '',
    externalSendEnabled: false,
  }
  const again = reviewContextHash({
    ...base,
    permitted: [...base.permitted].reverse(),
    external: [...base.external],
  })
  assert.equal(reviewContextHash(base), again)
  assert.notEqual(
    reviewContextHash(base),
    reviewContextHash({ ...base, externalSendEnabled: true }),
  )
  assert.notEqual(
    reviewContextHash(base),
    reviewContextHash({ ...base, title: 'Changed title' }),
  )
})

test('unsubscribe v1 keeps its return shape and v2 rejects a tampered token', () => {
  const env = { EMAIL_UNSUBSCRIBE_SECRET: 'synthetic-unsubscribe-secret' }
  const accountToken = createUnsubscribeToken(person, 'group_mail', env)
  assert.deepEqual(verifyUnsubscribeToken(accountToken, env), {
    accountId: person,
    category: 'group_mail',
  })
  const destination = '33333333-3333-4333-8333-333333333333'
  const externalToken = createExternalUnsubscribeToken(
    destination,
    'group_mail',
    env,
  )
  assert.equal(verifyUnsubscribeToken(externalToken, env), null)
  assert.deepEqual(readUnsubscribeToken(externalToken, env), {
    v: 2,
    destinationId: destination,
    category: 'group_mail',
  })
  const tampered = `${externalToken.slice(0, -1)}${externalToken.endsWith('a') ? 'b' : 'a'}`
  assert.equal(readUnsubscribeToken(tampered, env), null)
})

test('intelligence routes and the YOUNGO connector do not send external mail', () => {
  const mcp = readFileSync(
    new URL('../mcp-youngo/server.mjs', import.meta.url),
    'utf8',
  )
  const intelligence = readFileSync(
    new URL('../server/routes/intelligence.js', import.meta.url),
    'utf8',
  )
  for (const source of [mcp, intelligence]) {
    assert.equal(source.includes('mail_external'), false)
    assert.equal(source.includes('sendTemplatedEmail'), false)
    assert.equal(source.includes('mail_drafts'), false)
  }
})
