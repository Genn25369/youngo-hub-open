import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { chromium } from 'playwright'
import { startTestHub } from '../../scripts/ci/runtime.mjs'
import { withHubPage } from './page.mjs'
import {
  PUBLIC_PAGE_DEFAULTS,
  publicPageDocument,
} from '../../shared/publicPages.js'

let hub, browser
before(async () => {
  hub = await startTestHub()
  browser = await chromium.launch({ headless: true })
})
after(async () => {
  await browser?.close()
  if (hub) {
    try {
      await hub.pool.query(
        "DELETE FROM hub_content_publications WHERE content_type='page' AND published_by=$1",
        [hub.personas.operator.id],
      )
      await hub.pool.query(
        "DELETE FROM hub_content_revisions WHERE content_type='page' AND created_by=$1",
        [hub.personas.editor.id],
      )
    } finally {
      await hub.close()
    }
  }
})
const respond = (route, body, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })

test('public page reads omit cookies and keyboard recovery hides stale reviewed content on mobile', async () => {
  await withHubPage(
    hub,
    browser,
    async (page) => {
      let reads = 0,
        release
      const gate = new Promise((resolve) => {
        release = resolve
      })
      await page.route('**/api/pages/faq', async (route) => {
        assert.equal(route.request().headers().cookie, undefined)
        const read = ++reads
        if (read === 2) await gate
        await respond(
          route,
          read === 2
            ? { error: { message: 'Synthetic public page outage' } }
            : read >= 3
              ? {
                  state: 'unpublished',
                  document: null,
                  revisionId: null,
                  publishedAt: null,
                }
              : {
                  state: 'published',
                  revisionId: 'synthetic-public-revision',
                  publishedAt: null,
                  document: {
                    ...publicPageDocument(PUBLIC_PAGE_DEFAULTS.faq),
                    title: 'Synthetic reviewed public FAQ',
                  },
                },
          read === 2 ? 503 : 200,
        )
      })
      try {
        await page.goto(`${hub.origin}/about/faq`)
        await page
          .getByRole('heading', {
            name: 'Synthetic reviewed public FAQ',
            exact: true,
          })
          .waitFor()
        await page
          .getByRole('button', { name: 'Refresh page', exact: true })
          .focus()
        await page.keyboard.press('Enter')
        await page.getByText('Loading public page…', { exact: true }).waitFor()
        assert.equal(
          await page
            .getByRole('heading', {
              name: 'Synthetic reviewed public FAQ',
              exact: true,
            })
            .count(),
          0,
        )
        assert.equal(
          await page
            .getByRole('button', { name: 'Refresh page', exact: true })
            .isDisabled(),
          true,
        )
        release()
        await page
          .getByText('Synthetic public page outage', { exact: true })
          .waitFor()
        await page.getByRole('button', { name: 'Retry', exact: true }).focus()
        await page.keyboard.press('Enter')
        await page
          .getByRole('heading', {
            name: 'Page temporarily unpublished',
            exact: true,
          })
          .waitFor()
        assert.equal(
          await page
            .getByRole('heading', {
              name: 'Synthetic reviewed public FAQ',
              exact: true,
            })
            .count(),
          0,
        )
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
        )
        await page.goto(`${hub.origin}/about/contact`)
        await page
          .getByRole('heading', { name: 'Contact', exact: true })
          .waitFor()
        await page
          .getByRole('link', { name: 'Help & support', exact: true })
          .waitFor()
      } finally {
        release()
      }
    },
    'member',
    { width: 390, height: 844 },
  )
})

test('an editor updates a public page through independent review, publication and withdrawal', async () => {
  const title = 'Synthetic browser FAQ publication'
  await withHubPage(
    hub,
    browser,
    async (page) => {
      await page.goto(`${hub.origin}/staff/content`)
      await page
        .getByRole('button', {
          name: 'Edit Frequently asked questions',
          exact: true,
        })
        .click()
      await page.getByLabel('Title', { exact: true }).fill(title)
      await page
        .getByLabel('Introduction', { exact: true })
        .fill(
          'Synthetic public introduction retained for review and publication.',
        )
      await page
        .getByRole('button', { name: 'Save draft', exact: true })
        .click()
      // Saving opens the draft with its member preview.
      const panel = page.getByRole('dialog', { name: title })
      await panel
        .getByRole('button', { name: 'Send for review', exact: true })
        .click()
      await panel.getByText('In review', { exact: true }).waitFor()
    },
    'editor',
  )
  await withHubPage(
    hub,
    browser,
    async (page) => {
      await page.goto(`${hub.origin}/staff/content`)
      const row = page.locator('.contentQueueItem').filter({ hasText: title })
      await row.getByText('Review full page content', { exact: true }).click()
      await row
        .getByText(
          'Synthetic public introduction retained for review and publication.',
          { exact: true },
        )
        .waitFor()
      await row.getByRole('button', { name: 'Review', exact: true }).click()
      const panel = page.getByRole('dialog', { name: title })
      await panel.getByRole('button', { name: 'Approve', exact: true }).click()
      await panel.getByRole('button', { name: 'Publish', exact: true }).click()
      await panel.getByText('Published', { exact: true }).waitFor()
      await panel.getByRole('button', { name: 'Close' }).click()
      await page
        .getByRole('button', { name: `Withdraw ${title}`, exact: true })
        .waitFor()
      await page.goto(`${hub.origin}/about/faq`)
      await page.getByRole('heading', { name: title, exact: true }).waitFor()
      await page
        .getByText(
          'Source credits: Existing YOUNGO Hub public FAQ editorial baseline',
          { exact: true },
        )
        .waitFor()
      await page.goto(`${hub.origin}/staff/content`)
      await page
        .getByRole('button', { name: `Withdraw ${title}`, exact: true })
        .click()
      await page
        .getByLabel('Why should this public page be withdrawn?', {
          exact: true,
        })
        .fill('Synthetic withdrawal reviewed in a disposable test.')
      await page
        .getByRole('button', { name: 'Withdraw page', exact: true })
        .click()
      await page
        .getByRole('button', { name: `Withdraw ${title}`, exact: true })
        .waitFor({ state: 'detached' })
      await page.goto(`${hub.origin}/about/faq`)
      await page
        .getByRole('heading', {
          name: 'Page temporarily unpublished',
          exact: true,
        })
        .waitFor()
      assert.equal(
        await page.getByRole('heading', { name: title, exact: true }).count(),
        0,
      )
    },
    'operator',
  )
})

test('content studio clears unsaved composition after a real account switch', async () => {
  await withHubPage(
    hub,
    browser,
    async (page, context) => {
      await page.goto(`${hub.origin}/staff/content`)
      await page
        .getByRole('button', {
          name: 'New draft',
          exact: true,
        })
        .click()
      await page
        .getByLabel('Title', { exact: true })
        .fill('Private unsaved editor composition')
      const login = await context.request.post(`${hub.origin}/api/auth/login`, {
        data: {
          email: hub.personas.operator.email,
          password: hub.personas.operator.password,
        },
      })
      assert.equal(login.status(), 200)
      const other = await context.newPage()
      await other.goto(`${hub.origin}/staff/content`)
      await other
        .getByRole('button', { name: 'New draft', exact: true })
        .waitFor()
      await page.waitForFunction(
        (id) =>
          JSON.parse(localStorage.getItem('youngo-hub:session-account'))?.id ===
          id,
        hub.personas.operator.id,
      )
      await page
        .getByRole('button', { name: 'New draft', exact: true })
        .waitFor()
      assert.equal(await page.getByLabel('Title', { exact: true }).count(), 0)
      await page.getByRole('button', { name: 'New draft', exact: true }).click()
      assert.equal(
        await page.getByLabel('Title', { exact: true }).inputValue(),
        '',
      )
      assert.equal(
        await page
          .getByText('Private unsaved editor composition', { exact: true })
          .count(),
        0,
      )
    },
    'editor',
  )
})
