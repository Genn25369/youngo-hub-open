import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { chromium } from 'playwright'
import { startTestHub } from '../../scripts/ci/runtime.mjs'
import { withHubPage } from './page.mjs'

let hub, browser
before(async () => {
  hub = await startTestHub()
  browser = await chromium.launch({ headless: true })
})
after(async () => {
  await browser?.close()
  await hub?.close()
})

test('a page file removed by a release offers a reload that recovers', async () => {
  await withHubPage(
    hub,
    browser,
    async (page) => {
      const gone = await page.request.get(
        `${hub.origin}/assets/Negotiations-removed.js`,
      )
      assert.equal(gone.status(), 404)
      await page.route(/\/assets\/Negotiations-.*\.js/, (route) =>
        route.fulfill({ response: gone }),
      )
      await page.goto(`${hub.origin}/negotiations`)
      await page
        .getByRole('heading', { name: 'This page could not load' })
        .waitFor()
      // The navigation around the page is still there.
      assert.ok(await page.locator('#main-content').isVisible())

      await page.unroute(/\/assets\/Negotiations-.*\.js/)
      await page.getByRole('button', { name: 'Reload' }).click()
      await page.getByRole('heading', { name: 'Negotiations' }).waitFor()
    },
    null,
    { width: 390, height: 844 },
  )
})
