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
const withPage = (...args) => withHubPage(hub, browser, ...args)

test('WG contact home no longer offers a meeting with the owner or Jalo', async () => {
  await withPage(async (page) => {
    await page.goto(`${hub.origin}/`)
    await page.getByRole('heading', { name: 'Your week in YOUNGO' }).waitFor()
    assert.equal(
      await page.getByText('Book 45 minutes with the owner or Jalo').count(),
      0,
    )
    assert.equal(
      await page.getByText('WG section call', { exact: true }).count(),
      0,
    )

    await page.goto(`${hub.origin}/book`)
    await page.getByRole('heading', { name: 'Page not found' }).waitFor()
  }, 'contact')
})

test('admin desk no longer publishes the owner and Jalo call slots', async () => {
  await withPage(async (page) => {
    await page.goto(`${hub.origin}/admin`)
    await page.getByRole('heading', { name: 'Admin', exact: true }).waitFor()
    assert.equal(
      await page.getByText('WG section calls', { exact: true }).count(),
      0,
    )
  }, 'operator')
})
