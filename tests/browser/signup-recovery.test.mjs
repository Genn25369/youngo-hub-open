import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const origin = 'https://hub.test'
const dist = new URL('../../dist/', import.meta.url)

async function open(browser, { onRegister }) {
  const page = await browser.newPage({
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(10_000)
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === '/join')
      return route.fulfill({ path: fileURLToPath(new URL('index.html', dist)) })
    if (
      url.pathname.startsWith('/assets/') ||
      url.pathname === '/theme-init.js'
    )
      return route.fulfill({
        path: fileURLToPath(new URL(url.pathname.slice(1), dist)),
      })
    if (url.pathname === '/api/auth/register') return onRegister(route)
    return route.fulfill({ status: 401, json: {} })
  })
  await page.goto(`${origin}/join`)
  return page
}

async function tabTo(page, predicate, limit = 40) {
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab')
    if (await page.evaluate(predicate)) return true
  }
  return false
}

test('policy step works by keyboard at 320px, explains Continue and keeps consent explicit', async () => {
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.HUB_TEST_BROWSER_CHANNEL,
  })
  try {
    const page = await open(browser, {
      onRegister: (route) => route.fulfill({ status: 500, json: {} }),
    })
    const reason = page.locator('#mandate-continue-reason')
    await reason.waitFor()
    assert.match(await reason.textContent(), /open the full Membership Policy/)
    assert.ok(
      await tabTo(
        page,
        () =>
          document.activeElement?.tagName === 'BUTTON' &&
          /Read full Membership Policy/.test(
            document.activeElement.textContent,
          ),
      ),
    )
    await page.keyboard.press('Enter')
    await page.waitForFunction(() =>
      document.activeElement?.closest?.('#full-policy'),
    )
    const box = page.locator('.mandateCheck input')
    assert.equal(await box.isDisabled(), true)
    await page.keyboard.press('End')
    await page.waitForFunction(
      () => !document.querySelector('.mandateCheck input').disabled,
    )
    assert.match(await reason.textContent(), /Tick the confirmation box/)
    const continueButton = page.getByRole('button', {
      name: /Continue to account/,
    })
    assert.equal(await continueButton.getAttribute('aria-disabled'), 'true')
    await continueButton.click({ force: true })
    assert.equal(
      await page.getByRole('heading', { name: 'Join YOUNGO Hub' }).count(),
      0,
    )
    assert.ok(
      await tabTo(page, () => document.activeElement?.type === 'checkbox'),
    )
    await page.keyboard.press('Space')
    assert.ok(
      await tabTo(
        page,
        () =>
          document.activeElement?.tagName === 'BUTTON' &&
          /Continue to account/.test(document.activeElement.textContent),
        5,
      ),
    )
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Join YOUNGO Hub' }).waitFor()
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      'auth-title',
    )
    assert.ok(
      (await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )) <= 1,
    )
  } finally {
    await browser.close()
  }
})

test('a 429 keeps answers, shows when to retry, blocks double submits and never resubmits', async () => {
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.HUB_TEST_BROWSER_CHANNEL,
  })
  try {
    let calls = 0
    const page = await open(browser, {
      onRegister: async (route) => {
        calls += 1
        await new Promise((resolve) => setTimeout(resolve, 300))
        return route.fulfill({
          status: 429,
          headers: { 'Retry-After': '90' },
          json: {
            error: {
              code: 'rate_limited',
              message: 'Too many signup attempts.',
            },
          },
        })
      },
    })
    const { POLICY_VERSION } =
      await import('../../src/content/membershipPolicy.js')
    await page.evaluate((version) => {
      localStorage.setItem(
        'youngo-hub:membership-policy-ack',
        JSON.stringify({ version, acknowledgedAt: '2026-12-01T00:00:00Z' }),
      )
    }, POLICY_VERSION)
    await page.reload()
    await page.getByRole('heading', { name: 'Join YOUNGO Hub' }).waitFor()

    // Organisation: the disabled submit says why.
    await page
      .getByRole('radio', { name: /Organisation \/ NGO/ })
      .check({ force: true })
    assert.match(
      await page.locator('#auth-submit-reason').textContent(),
      /admitted observer NGO/,
    )
    await page
      .getByRole('radio', { name: /^Individual/ })
      .check({ force: true })

    const first = page.getByLabel(/First name/).first()
    await first.fill('Fixture')
    const submit = page.locator('.authSubmitBar button[type=submit]')
    await submit.dblclick({ force: true })
    await page
      .getByText(/You can submit again at \d\d:\d\d/)
      .first()
      .waitFor()
    assert.equal(calls, 1)
    assert.equal(await first.inputValue(), 'Fixture')
    assert.equal(await submit.isDisabled(), true)
    assert.match(await submit.textContent(), /Try again in 1:\d\d/)
    await page.waitForTimeout(1500)
    assert.equal(calls, 1)
    const stored = await page.evaluate(
      () =>
        JSON.stringify({ ...localStorage }) +
        JSON.stringify({ ...sessionStorage }),
    )
    assert.doesNotMatch(stored, /Fixture/)
  } finally {
    await browser.close()
  }
})
