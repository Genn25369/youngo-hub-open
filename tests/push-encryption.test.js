import assert from 'node:assert/strict'
import {
  createDecipheriv,
  createECDH,
  createPublicKey,
  hkdfSync,
  randomBytes,
  verify,
} from 'node:crypto'
import { EventEmitter } from 'node:events'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import https from 'node:https'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import webPush from '../server/lib/webPush.js'

// The other push tests replace web-push. This one lets it build and encrypt
// the request, stops it at the network, and reads it as a browser would.
const file = fileURLToPath(
  new URL('../data/push-subscriptions.json', import.meta.url),
)
const vapid = webPush.generateVAPIDKeys()

/** The browser's side of RFC 8291 (aes128gcm). */
function decrypt(body, browser, auth) {
  const derive = (key, salt, info, length) =>
    Buffer.from(hkdfSync('sha256', key, salt, info, length))
  const salt = body.subarray(0, 16)
  const keyEnd = 21 + body[20]
  const sender = body.subarray(21, keyEnd)
  const secret = derive(
    browser.computeSecret(sender),
    auth,
    Buffer.concat([
      Buffer.from('WebPush: info\0'),
      browser.getPublicKey(),
      sender,
    ]),
    32,
  )
  const decipher = createDecipheriv(
    'aes-128-gcm',
    derive(secret, salt, 'Content-Encoding: aes128gcm\0', 16),
    derive(secret, salt, 'Content-Encoding: nonce\0', 12),
  )
  decipher.setAuthTag(body.subarray(-16))
  const padded = Buffer.concat([
    decipher.update(body.subarray(keyEnd, -16)),
    decipher.final(),
  ])
  return padded.subarray(0, padded.lastIndexOf(2)).toString()
}

test('a push is signed, readable by the browser, and drops devices that are gone', async (t) => {
  const saved = existsSync(file) ? readFileSync(file, 'utf8') : null
  const environment = { ...process.env }
  Object.assign(process.env, {
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: 'mailto:test@example.org',
  })
  t.after(() => {
    for (const key of [
      'VAPID_PUBLIC_KEY',
      'VAPID_PRIVATE_KEY',
      'VAPID_SUBJECT',
    ]) {
      if (environment[key] === undefined) delete process.env[key]
      else process.env[key] = environment[key]
    }
    if (saved === null) rmSync(file, { force: true })
    else writeFileSync(file, saved)
  })

  const browser = createECDH('prime256v1')
  browser.generateKeys()
  const auth = randomBytes(16)
  const endpoint =
    'https://updates.push.services.mozilla.com/wpush/v2/synthetic'
  writeFileSync(
    file,
    JSON.stringify([
      {
        id: 'synthetic-device',
        accountId: 'synthetic-member',
        endpoint,
        keys: {
          p256dh: browser.getPublicKey('base64url'),
          auth: auth.toString('base64url'),
        },
      },
    ]),
  )

  let status = 201
  const sent = []
  t.mock.method(https, 'request', (options, onResponse) => {
    const chunks = []
    return Object.assign(new EventEmitter(), {
      write: (chunk) => chunks.push(Buffer.from(chunk)),
      end() {
        sent.push({ options, body: Buffer.concat(chunks) })
        const response = Object.assign(new EventEmitter(), {
          statusCode: status,
          headers: {},
        })
        onResponse(response)
        response.emit('data', '')
        response.emit('end')
      },
    })
  })
  const { deliverPushPayload } = await import('../server/lib/coyPush.js')
  const deliver = () =>
    deliverPushPayload({
      accountIds: ['synthetic-member'],
      title: 'Task for you: révision',
      body: 'Due 2027-01-15',
      url: '/work',
    })

  assert.equal((await deliver()).sent, 1)
  const [{ options, body }] = sent
  assert.equal(options.hostname, 'updates.push.services.mozilla.com')
  assert.equal(options.headers['Content-Encoding'], 'aes128gcm')
  const message = JSON.parse(decrypt(body, browser, auth))
  assert.equal(message.title, 'Task for you: révision')
  assert.deepEqual(message.data, { url: '/work' })

  const [, token, key] = options.headers.Authorization.match(
    /^vapid t=([^,]+), ?k=(.+)$/,
  )
  assert.equal(key, vapid.publicKey)
  const point = Buffer.from(key, 'base64url')
  const [head, claims, signature] = token.split('.')
  assert.ok(
    verify(
      'sha256',
      Buffer.from(`${head}.${claims}`),
      {
        key: createPublicKey({
          format: 'jwk',
          key: {
            kty: 'EC',
            crv: 'P-256',
            x: point.subarray(1, 33).toString('base64url'),
            y: point.subarray(33).toString('base64url'),
          },
        }),
        dsaEncoding: 'ieee-p1363',
      },
      Buffer.from(signature, 'base64url'),
    ),
  )
  assert.equal(
    JSON.parse(Buffer.from(claims, 'base64url')).sub,
    'mailto:test@example.org',
  )

  status = 410
  const gone = await deliver()
  assert.equal(gone.sent, 0)
  assert.equal(gone.pruned, 1)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), [])
})
