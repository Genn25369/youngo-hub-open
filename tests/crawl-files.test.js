import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from '../server/app.js'

const publicDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../public',
)

const publicPages = [
  'https://youngohub.org/',
  'https://youngohub.org/about',
  'https://youngohub.org/about/working-groups',
  'https://youngohub.org/about/resources',
  'https://youngohub.org/about/gys',
  'https://youngohub.org/about/coy',
  'https://youngohub.org/about/faq',
  'https://youngohub.org/about/organisation',
  'https://youngohub.org/about/contact',
  'https://youngohub.org/privacy',
  'https://youngohub.org/join',
  'https://youngohub.org/signin',
  'https://youngohub.org/negotiations',
  'https://youngohub.org/consultation',
  'https://youngohub.org/consultation/recap',
]

function startApp() {
  const app = createApp({ env: { NODE_ENV: 'test' }, dist: publicDir })
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({
        origin: `http://127.0.0.1:${server.address().port}`,
        close: () =>
          new Promise((done) => {
            server.closeAllConnections?.()
            server.close(done)
          }),
      })
    })
  })
}

test('robots.txt and sitemap.xml are crawl files, not the app page', async (t) => {
  const { origin, close } = await startApp()
  t.after(() => close())

  const robots = await fetch(`${origin}/robots.txt`)
  const robotsBody = await robots.text()
  assert.equal(robots.status, 200)
  assert.match(robots.headers.get('content-type'), /^text\/plain/)
  assert.match(robotsBody, /^User-agent: \*/)
  assert.match(robotsBody, /^Allow: \/$/m)
  assert.match(robotsBody, /^Disallow: \/admin$/m)
  assert.match(robotsBody, /^Disallow: \/account$/m)
  assert.match(robotsBody, /^Disallow: \/staff$/m)
  assert.match(robotsBody, /^Disallow: \/platform$/m)
  assert.match(robotsBody, /^Disallow: \/landingV2$/m)
  assert.match(robotsBody, /^Disallow: \/submissions$/m)
  assert.doesNotMatch(robotsBody, /^Disallow: \/about/m)
  assert.doesNotMatch(robotsBody, /^Disallow: \/privacy/m)
  assert.match(robotsBody, /^Sitemap: https:\/\/youngohub\.org\/sitemap\.xml$/m)
  assert.equal(robotsBody.includes('<!doctype html'), false)

  const sitemap = await fetch(`${origin}/sitemap.xml`)
  const sitemapBody = await sitemap.text()
  assert.equal(sitemap.status, 200)
  assert.match(sitemap.headers.get('content-type'), /^text\/xml/)
  assert.match(
    sitemapBody,
    /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/,
  )
  const locs = [...sitemapBody.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => match[1],
  )
  assert.deepEqual(locs, publicPages)
  assert.equal(sitemapBody.includes('/admin'), false)
  assert.equal(sitemapBody.includes('<!doctype html'), false)
})
