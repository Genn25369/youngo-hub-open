import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'
import { withHubPage } from './page.mjs'

process.env.USAGE_INSIGHTS_ENABLED = 'true'
const { startTestHub } = await import('../../scripts/ci/runtime.mjs')

let hub, browser

before(async () => {
  hub = await startTestHub()
  await hub.pool.query('DELETE FROM usage_daily')
  browser = await chromium.launch({ headless: true })
})

after(async () => {
  await browser?.close()
  await hub?.pool.query('DELETE FROM usage_daily')
  await hub?.close()
})

const counted = (page) =>
  page.waitForResponse((r) => r.url().endsWith('/api/member/usage/view'))

test('a member moving around the Hub is counted, and an admin sees totals only', async () => {
  await withHubPage(
    hub,
    browser,
    async (page) => {
      const sent = []
      page.on('request', (request) => {
        if (request.url().endsWith('/usage/view')) sent.push(request.postData())
      })
      await Promise.all([counted(page), page.goto(`${hub.origin}/calendar`)])
      await Promise.all([
        counted(page),
        page.goto(`${hub.origin}/groups/finance`),
      ])
      assert.deepEqual(sent, ['{"page":"calendar"}', '{"page":"group"}'])
    },
    'member',
  )
  await withHubPage(
    hub,
    browser,
    async (page) => {
      await page.goto(`${hub.origin}/admin`)
      await page.getByRole('link', { name: 'Usage', exact: true }).click()
      await page.getByRole('heading', { name: 'Usage', level: 1 }).waitFor()
      await page.getByRole('row', { name: /Working group page/ }).waitFor()
      const text = await page.locator('#main-content').innerText()
      assert.doesNotMatch(text, /Synthetic|@|finance/)
      await page.getByRole('button', { name: 'Last 7 days' }).click()
      await page.getByRole('row', { name: /Calendar/ }).waitFor()
    },
    'operator',
  )
})
