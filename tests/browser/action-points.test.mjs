import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { chromium } from 'playwright'
import { startTestHub } from '../../scripts/ci/runtime.mjs'
import { withHubPage } from './page.mjs'

let hub, browser

before(async () => {
  hub = await startTestHub()
  browser = await chromium.launch({ headless: true })
  const key = 'ap-browser-call-' + Date.now()
  const rev = await hub.pool.query(
    "INSERT INTO hub_content_revisions(content_type,content_key,payload,status,created_by) VALUES('announcement',$3,$1,'published',$2) RETURNING id",
    [
      {
        slug: key,
        title: 'Call for Contact Points: browser test',
        body: 'Deadline: 30 December 2099, 23:59 CET\nApply here: https://forms.gle/Ex000000025',
      },
      hub.personas.operator.id,
      key,
    ],
  )
  await hub.pool.query(
    "INSERT INTO hub_content_publications(content_type,content_key,payload,revision_id,published_by) VALUES('announcement',$4,$1,$2,$3)",
    [
      {
        slug: key,
        title: 'Call for Contact Points: browser test',
        body: 'Deadline: 30 December 2099, 23:59 CET\nApply here: https://forms.gle/Ex000000025',
      },
      rev.rows[0].id,
      hub.personas.operator.id,
      key,
    ],
  )
})
after(async () => {
  await browser?.close()
  await hub?.close()
})

test('phone bottom bar opens Action points and lists open calls', async () => {
  await withHubPage(
    hub,
    browser,
    async (page) => {
      await page.goto(hub.origin + '/')
      const nav = page.getByRole('navigation', { name: 'Quick navigation' })
      assert.equal(await nav.getByText('Calls', { exact: true }).count(), 0)
      await nav.getByRole('link', { name: 'Action points' }).click()
      await page
        .getByRole('heading', { name: 'Action points', level: 1 })
        .waitFor()
      await page
        .getByText('Call for Contact Points: browser test')
        .first()
        .waitFor()
      assert.equal(
        await page.getByRole('heading', { name: 'Get set up' }).count(),
        0,
      )
      const row = page.locator('li.apSwipe', {
        hasText: 'Call for Contact Points: browser test',
      })
      assert.equal(await row.count(), 1, 'each call is listed once')
      await row.locator('button.apRowMain').click()
      const sheet = page.getByRole('dialog')
      await sheet.waitFor()
      const apply = sheet.getByRole('link', { name: /Apply/ }).first()
      assert.equal(
        await apply.getAttribute('href'),
        'https://forms.gle/Ex000000025',
      )
      assert.ok(
        await sheet.getByRole('button', { name: 'Add to calendar' }).count(),
      )
      await sheet.getByRole('button', { name: 'Close details' }).click()
      await row.getByRole('button', { name: /^Mark done/ }).click()
      await page.getByRole('button', { name: 'Undo' }).click()
      assert.equal(await row.count(), 1, 'Undo brings the item back')
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      )
      assert.equal(overflow, false, 'no horizontal overflow on a phone')
    },
    'member',
    { width: 390, height: 844 },
  )
})

test('signed-out visitors are sent to sign in instead of Action points data', async () => {
  const response = await fetch(hub.origin + '/api/member/action-points')
  assert.equal(response.status, 401)
})
