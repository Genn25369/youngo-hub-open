import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { router } from '../server/routes/member/ngo.js'
import { canUploadAsIs, MAX_PHOTO_BYTES } from '../src/lib/photoPrep.js'

function routes() {
  return router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) =>
      Object.keys(layer.route.methods).map(
        (method) => `${method.toUpperCase()} ${layer.route.path}`,
      ),
    )
}

test('affiliation routes live under /ngo, where the profile and NGO portal call them', async () => {
  const served = routes()
  for (const route of [
    'GET /ngo/organisations',
    'GET /ngo/affiliations',
    'POST /ngo/affiliations',
    'POST /ngo/affiliations/:id/decide',
  ]) {
    assert.ok(served.includes(route), `${route} is not registered`)
  }
  assert.ok(!served.includes('GET /organisations'))
  assert.ok(!served.includes('GET /affiliations'))

  const [profile, portal] = await Promise.all([
    readFile('src/components/OrgAffiliation.jsx', 'utf8'),
    readFile('src/pages/NgoPortal.jsx', 'utf8'),
  ])
  assert.match(profile, /'\/member\/ngo\/affiliations'/)
  assert.match(profile, /'\/member\/ngo\/organisations'/)
  assert.match(portal, /\/member\/ngo\/affiliations\/\$\{id\}\/decide/)
})

test('small JPEG, PNG and WebP photos upload unchanged; others are prepared first', () => {
  const file = (type, size) => ({ type, size })
  assert.equal(canUploadAsIs(file('image/jpeg', 200_000)), true)
  assert.equal(canUploadAsIs(file('image/webp', MAX_PHOTO_BYTES)), true)
  assert.equal(canUploadAsIs(file('image/png', MAX_PHOTO_BYTES + 1)), false)
  assert.equal(canUploadAsIs(file('image/heic', 100_000)), false)
  assert.equal(canUploadAsIs(null), false)
})
