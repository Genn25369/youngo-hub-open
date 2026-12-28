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

const person = (id, displayName) => ({
  id,
  displayName,
  headline: 'Synthetic shared member headline',
  bio: 'Synthetic shared member biography',
  teams: [],
  workingGroups: [],
  expertiseTags: [],
})

test('member directory closes selected profiles during failed rechecks and recovers to an empty list', async () => {
  await withPage(
    async (page) => {
      let reads = 0,
        release
      const gate = new Promise((resolve) => {
        release = resolve
      })
      const record = person('synthetic-member', 'Synthetic visible member')
      await page.route('**/api/member/people?*', async (route) => {
        const read = ++reads
        if (read === 2) await gate
        await route.fulfill({
          status: read === 2 ? 403 : 200,
          contentType: 'application/json',
          body: JSON.stringify(
            read === 2
              ? { error: { message: 'Synthetic directory access denial' } }
              : { items: read === 1 ? [record] : [] },
          ),
        })
      })
      try {
        await page.goto(`${hub.origin}/directory/people`)
        await page
          .getByRole('button', { name: record.displayName, exact: true })
          .click()
        const panel = page.getByRole('complementary', {
          name: 'Member profile',
          exact: true,
        })
        await panel.getByText(record.bio, { exact: true }).waitFor()
        await panel
          .getByRole('button', { name: 'Refresh profile', exact: true })
          .click()
        await page
          .getByText('Loading member profiles…', { exact: true })
          .waitFor()
        assert.equal(await panel.count(), 0)
        assert.equal(
          await page.getByText(record.displayName, { exact: true }).count(),
          0,
        )
        const refresh = page.getByRole('button', {
          name: 'Refresh members',
          exact: true,
        })
        assert.equal(await refresh.isDisabled(), true)
        release()
        await page
          .getByText('Synthetic directory access denial', { exact: true })
          .waitFor()
        assert.equal(
          await page.getByText(record.bio, { exact: true }).count(),
          0,
        )
        assert.equal(
          await page
            .getByText('No visible profiles match', { exact: true })
            .count(),
          0,
        )
        const retry = page.getByRole('button', { name: 'Retry', exact: true })
        await retry.focus()
        await page.keyboard.press('Enter')
        await page
          .getByText('No visible profiles match', { exact: true })
          .waitFor()
        assert.equal(await panel.count(), 0)
        assert.equal(
          await page.getByText(record.displayName, { exact: true }).count(),
          0,
        )
        const bounds = await page.evaluate(() => ({
          width: innerWidth,
          content: document.documentElement.scrollWidth,
        }))
        assert.ok(bounds.content <= bounds.width + 1)
      } finally {
        release()
      }
    },
    'member',
    { width: 390, height: 844 },
  )
})

test('member directory ignores delayed search results and rechecks working-group filters', async () => {
  await withPage(async (page) => {
    let release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    const old = person('synthetic-alpha', 'Synthetic outdated search member')
    const current = person('synthetic-beta', 'Synthetic current search member')
    await page.route('**/api/member/people?*', async (route) => {
      const params = new URL(route.request().url()).searchParams
      if (params.get('search') === 'alpha') await gate
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          items: params.get('workingGroup')
            ? []
            : params.get('search') === 'alpha'
              ? [old]
              : [current],
        }),
      })
    })
    try {
      await page.goto(`${hub.origin}/directory/people`)
      await page
        .getByRole('button', { name: current.displayName, exact: true })
        .waitFor()
      const search = page.getByRole('searchbox', {
        name: 'Search people, organisations, skills, or topics',
        exact: true,
      })
      await search.fill('alpha')
      const started = page.waitForRequest(
        (request) =>
          new URL(request.url()).searchParams.get('search') === 'alpha',
      )
      await search.press('Enter')
      await started
      await page
        .getByText('Loading member profiles…', { exact: true })
        .waitFor()
      await search.fill('beta')
      await search.press('Enter')
      await page
        .getByRole('button', { name: current.displayName, exact: true })
        .waitFor()
      const late = page.waitForResponse(
        (response) =>
          new URL(response.url()).searchParams.get('search') === 'alpha',
      )
      release()
      await (await late).finished()
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      )
      assert.equal(
        await page.getByText(old.displayName, { exact: true }).count(),
        0,
      )
      await page
        .getByRole('combobox', { name: 'Filter by working group', exact: true })
        .selectOption('finance')
      await page
        .getByText('No visible profiles match', { exact: true })
        .waitFor()
      assert.equal(
        await page.getByText(current.displayName, { exact: true }).count(),
        0,
      )
      await page.getByRole('button', { name: 'Clear', exact: true }).click()
      await page
        .getByRole('button', { name: current.displayName, exact: true })
        .waitFor()
      assert.equal(await search.inputValue(), '')
    } finally {
      release()
    }
  }, 'member')
})

test('contact directory distinguishes outages and hides stale contact channels during refresh', async () => {
  await withPage(async (page) => {
    let reads = 0,
      release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    const name = 'Synthetic constituency contact'
    await page.route('**/api/directory', async (route) => {
      const read = ++reads
      if (read === 3) await gate
      const failed = read === 1 || read === 3
      await route.fulfill({
        status: failed ? 503 : 200,
        contentType: 'application/json',
        body: JSON.stringify(
          failed
            ? { error: { message: 'Synthetic contact directory outage' } }
            : {
                items:
                  read === 2
                    ? [
                        {
                          group: 'focal_points',
                          roleTitle: 'Synthetic focal contact',
                          personName: name,
                          publicEmail: 'directory@example.invalid',
                        },
                      ]
                    : [],
              },
        ),
      })
    })
    try {
      await page.goto(`${hub.origin}/directory`)
      const retry = page.getByRole('button', { name: 'Retry', exact: true })
      await retry.waitFor()
      assert.equal(
        await page.getByText('Directory is empty', { exact: true }).count(),
        0,
      )
      await retry.focus()
      await page.keyboard.press('Enter')
      await page.getByText(name, { exact: true }).waitFor()
      const refresh = page.getByRole('button', {
        name: 'Refresh contacts',
        exact: true,
      })
      await refresh.click()
      await page
        .getByText('Loading directory contacts…', { exact: true })
        .waitFor()
      assert.equal(await refresh.isDisabled(), true)
      assert.equal(await page.getByText(name, { exact: true }).count(), 0)
      assert.equal(
        await page
          .getByRole('link', { name: 'directory@example.invalid', exact: true })
          .count(),
        0,
      )
      release()
      await retry.waitFor()
      assert.equal(
        await page.getByText('Directory is empty', { exact: true }).count(),
        0,
      )
      await retry.focus()
      await page.keyboard.press('Enter')
      await page.getByText('Directory is empty', { exact: true }).waitFor()
      assert.equal(await page.getByText(name, { exact: true }).count(), 0)
    } finally {
      release()
    }
  }, 'member')
})
