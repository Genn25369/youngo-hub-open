import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  CONTACT_REQUEST_LIMITS,
  validateContactReply,
  validateContactRequest,
} from '../shared/wgContactRequests.js'

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8')

test('contact requests validate kind, subject and message length', () => {
  const bad = validateContactRequest({
    kind: 'shout',
    subject: ' a ',
    body: 'hi',
  })
  assert.deepEqual(Object.keys(bad.fields).sort(), ['body', 'kind', 'subject'])

  const long = validateContactRequest({
    kind: 'message',
    subject: 'x'.repeat(CONTACT_REQUEST_LIMITS.subjectMax + 1),
    body: 'y'.repeat(CONTACT_REQUEST_LIMITS.bodyMax + 1),
  })
  assert.ok(long.fields.subject && long.fields.body)

  const ok = validateContactRequest({
    kind: 'request',
    subject: '  Add me\nto the call  ',
    body: 'Line one\r\n\r\n\r\n\r\nLine two\u0007',
    clientRequestId: 'abc',
  })
  assert.deepEqual(ok.value, {
    kind: 'request',
    subject: 'Add me to the call',
    body: 'Line one\n\nLine two',
    clientRequestId: null,
  })
})

test('contact replies need text unless the request is only closed', () => {
  assert.ok(validateContactReply({ status: 'answered', body: ' ' }).fields.body)
  assert.deepEqual(validateContactReply({ status: 'closed' }).value, {
    body: null,
    status: 'closed',
  })
  assert.ok(
    validateContactReply({ status: 'deleted', body: 'x' }).fields.status,
  )
})

test('contact-point messaging stays in-app and never selects contact details', async () => {
  const [lib, routes, migration] = await Promise.all([
    read('server/lib/wgContactRequests.js'),
    read('server/routes/member/wgContact.js'),
    read('migrations/066_wg_contact_requests.sql'),
  ])
  const code = (text) => text.replace(/^\s*\/\/.*$/gm, '')
  assert.doesNotMatch(
    code(lib),
    /\bemail\b|phone|channel_value|enqueueNotification|dispatchNotification|enqueuePush/i,
  )
  assert.doesNotMatch(routes, /sendMail|nodemailer|enqueueNotification/)
  assert.match(lib, /createInboxNotification/)
  assert.match(routes, /isWgContactPoint/)
  assert.match(migration, /client_request_id/)
})
