import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium, devices } from 'playwright'
import { POLICY_VERSION } from '../../src/content/membershipPolicy.js'
import { STORAGE_KEY } from '../../src/lib/membershipGate.js'

const origin = 'https://hub.test'
const dist = new URL('../../dist/', import.meta.url)

test('mobile signup has populated location pickers and submits their selections', async () => {
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.HUB_TEST_BROWSER_CHANNEL,
  })
  try {
    const page = await browser.newPage({
      ...devices['Pixel 7'],
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(10_000)
    await page.addInitScript(
      ({ key, version }) => {
        localStorage.setItem(
          key,
          JSON.stringify({ version, acknowledgedAt: '2026-12-01T00:00:00Z' }),
        )
      },
      { key: STORAGE_KEY, version: POLICY_VERSION },
    )
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== origin) return route.abort()
      if (url.pathname === '/join') {
        return route.fulfill({
          path: fileURLToPath(new URL('index.html', dist)),
        })
      }
      if (
        url.pathname.startsWith('/assets/') ||
        url.pathname === '/theme-init.js'
      ) {
        return route.fulfill({
          path: fileURLToPath(new URL(url.pathname.slice(1), dist)),
        })
      }
      if (url.pathname === '/api/auth/register') {
        return route.fulfill({
          status: 400,
          json: {
            error: {
              code: 'validation',
              fields: { phone: 'Enter a phone number.' },
            },
          },
        })
      }
      return route.fulfill({ status: 401, json: {} })
    })
    await page.goto(`${origin}/join`)
    const region = page.getByRole('combobox', {
      name: /Region \(UN classifications\)/,
    })
    const nationality = page.getByRole('combobox', { name: /^Nationality/ })
    const country = page.getByRole('combobox', {
      name: /^Country of residence/,
    })
    await region.waitFor()
    for (const [picker, count] of [
      [region, 5],
      [nationality, 100],
      [country, 200],
    ]) {
      assert.equal(
        await picker.evaluate((element) => element.localName),
        'select',
      )
      assert.ok(
        (await picker.locator('option:not([disabled])').count()) >= count,
      )
    }
    await region.selectOption('Africa')
    await nationality.selectOption('Kenyan')
    await country.selectOption('Kenya')

    const [submitted] = await Promise.all([
      page.waitForRequest(`${origin}/api/auth/register`),
      page.getByRole('button', { name: /Submit & open hub/i }).click(),
    ])
    const payload = submitted.postDataJSON()
    assert.equal(payload.region, 'Africa')
    assert.equal(payload.nationality, 'Kenyan')
    assert.equal(payload.countryOfResidence, 'Kenya')
    await page.getByText('Enter a phone number.', { exact: true }).waitFor()
    assert.equal(await nationality.inputValue(), 'Kenyan')

    await page.getByText('Organisation / NGO', { exact: true }).click()
    await page.getByText(/^Yes.*admitted$/).click()
    const orgRegion = page.getByRole('combobox', {
      name: /Region where legally established/,
    })
    const orgCountry = page.getByRole('combobox', {
      name: /Country where legally established/,
    })
    await orgRegion.selectOption('Asia-Pacific')
    await orgCountry.selectOption('Thailand')
    assert.equal(await orgRegion.inputValue(), 'Asia-Pacific')
    assert.equal(await orgCountry.inputValue(), 'Thailand')
  } finally {
    await browser.close()
  }
})
