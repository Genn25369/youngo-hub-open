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
const syntheticMember = {
  account_id: 'synthetic-finance-member',
  wg_slug: 'finance',
  name: 'Synthetic private Finance member',
  email: 'finance-member@example.invalid',
  status: 'pending_approval',
  role_in_wg: 'member',
}

test('Contact Point navigation clears prior members, filters and activity drafts and ignores late reads', async () => {
  await withPage(
    async (page) => {
      let financeReads = 0,
        energyReads = 0
      let releaseFinance, releaseEnergy
      const financeGate = new Promise((resolve) => {
        releaseFinance = resolve
      })
      const energyGate = new Promise((resolve) => {
        releaseEnergy = resolve
      })
      await page.route('**/api/member/cp/finance/members', async (route) => {
        if (++financeReads === 2) await financeGate
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ items: [syntheticMember] }),
        })
      })
      await page.route('**/api/member/cp/energy/members', async (route) => {
        const read = ++energyReads
        if (read === 1) await energyGate
        await route.fulfill({
          status: read === 1 ? 503 : 200,
          contentType: 'application/json',
          body: JSON.stringify(
            read === 1
              ? { error: { message: 'Synthetic Energy membership outage' } }
              : { items: [] },
          ),
        })
      })
      const assertPrivateHidden = async () => {
        assert.equal(
          await page.getByText(syntheticMember.name, { exact: true }).count(),
          0,
        )
        assert.equal(
          await page.getByText(syntheticMember.email, { exact: true }).count(),
          0,
        )
        assert.equal(
          await page
            .getByRole('button', { name: 'Approve', exact: true })
            .count(),
          0,
        )
        assert.equal(
          await page
            .getByRole('button', { name: 'Reject', exact: true })
            .count(),
          0,
        )
      }
      try {
        await page.goto(`${hub.origin}/cp/finance`)
        await page.getByText(syntheticMember.name, { exact: true }).waitFor()
        await page.getByRole('button', { name: 'All (1)', exact: true }).click()
        await page
          .getByRole('button', { name: 'Add activity', exact: true })
          .click()
        const panel = page.getByRole('dialog', {
          name: 'Add activity',
          exact: true,
        })
        await panel
          .getByLabel('Title', { exact: true })
          .fill('Synthetic Finance activity draft')
        await page.keyboard.press('Escape')
        await panel.waitFor({ state: 'hidden' })
        const refresh = page.getByRole('button', {
          name: 'Refresh membership',
          exact: true,
        })
        const financeStarted = page.waitForRequest((request) =>
          request.url().endsWith('/api/member/cp/finance/members'),
        )
        await refresh.click()
        await financeStarted
        await page
          .getByText('Loading group membership…', { exact: true })
          .waitFor()
        assert.equal(await refresh.isDisabled(), true)
        await assertPrivateHidden()
        assert.equal(
          await page
            .getByText('No members in this view', { exact: true })
            .count(),
          0,
        )
        const energyStarted = page.waitForRequest((request) =>
          request.url().endsWith('/api/member/cp/energy/members'),
        )
        await page.evaluate(() => {
          window.history.pushState({}, '', '/cp/energy')
          window.dispatchEvent(new PopStateEvent('popstate'))
        })
        await energyStarted
        await assertPrivateHidden()
        assert.equal(
          await page
            .getByRole('button', { name: 'Add activity', exact: true })
            .count(),
          0,
        )
        const late = page.waitForResponse((response) =>
          response.url().endsWith('/api/member/cp/finance/members'),
        )
        releaseFinance()
        await (await late).finished()
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        )
        await assertPrivateHidden()
        releaseEnergy()
        await page
          .getByText('Synthetic Energy membership outage', { exact: true })
          .waitFor()
        assert.equal(
          await page
            .getByText('No members in this view', { exact: true })
            .count(),
          0,
        )
        const retry = page.getByRole('button', { name: 'Retry', exact: true })
        await retry.focus()
        await page.keyboard.press('Enter')
        await page
          .getByText('No members in this view', { exact: true })
          .waitFor()
        await assertPrivateHidden()
        assert.equal(
          await page
            .getByRole('button', { name: 'Awaiting review (0)', exact: true })
            .getAttribute('aria-pressed'),
          'true',
        )
        await page
          .getByRole('button', { name: 'Add activity', exact: true })
          .click()
        assert.equal(
          await panel.getByLabel('Title', { exact: true }).inputValue(),
          '',
        )
        await page.keyboard.press('Escape')
        await panel.waitFor({ state: 'hidden' })
        const bounds = await page.evaluate(() => ({
          width: innerWidth,
          content: document.documentElement.scrollWidth,
        }))
        assert.ok(bounds.content <= bounds.width + 1)
      } finally {
        releaseFinance()
        releaseEnergy()
      }
    },
    'operator',
    { width: 390, height: 844 },
  )
})

test('Contact Point review disables duplicate actions and rechecks membership after a denial', async () => {
  await withPage(async (page) => {
    let denied = false,
      writes = 0
    let releaseReview
    const reviewGate = new Promise((resolve) => {
      releaseReview = resolve
    })
    await page.route('**/api/member/cp/finance/members', (route) =>
      route.fulfill({
        status: denied ? 403 : 200,
        contentType: 'application/json',
        body: JSON.stringify(
          denied
            ? { error: { message: 'Synthetic membership access revoked' } }
            : { items: [syntheticMember] },
        ),
      }),
    )
    await page.route(
      '**/api/member/cp/finance/members/*/role',
      async (route) => {
        writes += 1
        assert.deepEqual(route.request().postDataJSON(), {
          role: 'member',
          status: 'active',
        })
        await reviewGate
        denied = true
        await route.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { message: 'Synthetic review denied' },
          }),
        })
      },
    )
    try {
      await page.goto(`${hub.origin}/cp/finance`)
      const approve = page.getByRole('button', { name: 'Approve', exact: true })
      await approve.waitFor()
      const started = page.waitForRequest((request) =>
        request.url().endsWith('/role'),
      )
      await approve.click()
      await started
      assert.equal(await approve.isDisabled(), true)
      assert.equal(
        await page
          .getByRole('button', { name: 'Reject', exact: true })
          .isDisabled(),
        true,
      )
      assert.equal(
        await page
          .getByRole('button', { name: 'Add activity', exact: true })
          .isDisabled(),
        true,
      )
      assert.equal(
        await page
          .getByRole('button', { name: 'Refresh membership', exact: true })
          .isDisabled(),
        true,
      )
      releaseReview()
      await page
        .getByText('Synthetic membership access revoked', { exact: true })
        .waitFor()
      assert.equal(writes, 1)
      assert.equal(
        await page.getByText(syntheticMember.name, { exact: true }).count(),
        0,
      )
      assert.equal(await approve.count(), 0)
      assert.equal(
        await page
          .getByRole('button', { name: 'Add activity', exact: true })
          .count(),
        0,
      )
      assert.equal(
        await page
          .getByText('No members in this view', { exact: true })
          .count(),
        0,
      )
      denied = false
      const retry = page.getByRole('button', { name: 'Retry', exact: true })
      await retry.focus()
      await page.keyboard.press('Enter')
      await approve.waitFor()
      assert.equal(await approve.isDisabled(), false)
    } finally {
      releaseReview()
    }
  }, 'operator')
})

test('Contact Point same-group recovery preserves unsaved activity composition', async () => {
  await withPage(async (page) => {
    let reads = 0
    let release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    await page.route('**/api/member/cp/finance/members', async (route) => {
      const read = ++reads
      if (read === 2) await gate
      await route.fulfill({
        status: read === 2 ? 503 : 200,
        contentType: 'application/json',
        body: JSON.stringify(
          read === 2
            ? { error: { message: 'Synthetic Finance membership outage' } }
            : { items: [syntheticMember] },
        ),
      })
    })
    try {
      await page.goto(`${hub.origin}/cp/finance`)
      await page.getByText(syntheticMember.name, { exact: true }).waitFor()
      const add = page.getByRole('button', {
        name: 'Add activity',
        exact: true,
      })
      await add.click()
      const panel = page.getByRole('dialog', {
        name: 'Add activity',
        exact: true,
      })
      await panel
        .getByLabel('Title', { exact: true })
        .fill('Synthetic unsaved activity')
      await panel
        .getByLabel('Details', { exact: true })
        .fill('Synthetic unsaved details')
      await page.keyboard.press('Escape')
      await panel.waitFor({ state: 'hidden' })
      await page
        .getByRole('button', { name: 'Refresh membership', exact: true })
        .click()
      await page
        .getByText('Loading group membership…', { exact: true })
        .waitFor()
      assert.equal(await add.count(), 0)
      release()
      const retry = page.getByRole('button', { name: 'Retry', exact: true })
      await retry.waitFor()
      assert.equal(
        await page.getByText(syntheticMember.name, { exact: true }).count(),
        0,
      )
      await retry.focus()
      await page.keyboard.press('Enter')
      await page.getByText(syntheticMember.name, { exact: true }).waitFor()
      await add.click()
      assert.equal(
        await panel.getByLabel('Title', { exact: true }).inputValue(),
        'Synthetic unsaved activity',
      )
      assert.equal(
        await panel.getByLabel('Details', { exact: true }).inputValue(),
        'Synthetic unsaved details',
      )
    } finally {
      release()
    }
  }, 'operator')
})
