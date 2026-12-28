import assert from 'node:assert/strict'
import { startTestHub } from './runtime.mjs'

const hub = await startTestHub()
try {
  const page = await fetch(hub.origin)
  assert.equal(page.status, 200)
  const html = await page.text()
  assert.match(html, /\/assets\//)
  assert.equal(page.headers.get('x-powered-by'), null)
  assert.match(
    page.headers.get('content-security-policy'),
    /frame-ancestors 'none'/,
  )
  const event = await hub.request(`/api/events/${hub.event.slug}`)
  assert.equal(event.response.status, 200)
  const denied = await hub.request('/api/member/access')
  assert.equal(denied.response.status, 401)
  const cookie = await hub.login('member')
  const access = await hub.request('/api/member/access', { cookie })
  assert.equal(access.response.status, 200)
  assert.equal(access.response.headers.get('cache-control'), 'no-store')
  const consultationPage = await fetch(hub.origin + '/2027')
  assert.equal(consultationPage.status, 200)
  const entry = (await consultationPage.text()).match(
    /<script[^>]+src="(\/assets\/[^"]+\.js)"/,
  )
  assert.ok(
    entry,
    'The consultation route must serve the current application bundle.',
  )
  const asset = await fetch(hub.origin + entry[1])
  assert.equal(asset.status, 200)
  assert.match(asset.headers.get('content-type'), /javascript/)
  await asset.body.cancel()

  const consultation = await hub.request('/api/youngo-2027')
  assert.equal(consultation.response.status, 200)
  assert.equal(consultation.response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(Object.keys(consultation.data), ['cycle'])
  assert.deepEqual(Object.keys(consultation.data.cycle).sort(), [
    'closesAt',
    'councilDraftDue',
    'decisionDue',
    'opensAt',
    'phase',
    'publicationDue',
    'publishedAt',
    'workplanUrl',
  ])
  const privateConsultation = '/api/member/youngo-2027'
  assert.equal((await hub.request(privateConsultation)).response.status, 401)
  const overview = await hub.request(privateConsultation, { cookie })
  assert.equal(overview.response.status, 200)
  assert.equal(overview.response.headers.get('cache-control'), 'no-store')
  assert.equal(overview.data.access.canManage, false)
  const exported = await hub.request(privateConsultation + '/export', {
    cookie,
  })
  assert.equal(exported.response.status, 403)

  console.log(
    'Production build, PostgreSQL content, login, private routes and /2027 smoke passed.',
  )
} finally {
  await hub.close()
}
