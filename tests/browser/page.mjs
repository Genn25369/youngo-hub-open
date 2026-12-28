import assert from 'node:assert/strict'

export async function withHubPage(
  hub,
  browser,
  run,
  persona,
  viewport = { width: 1280, height: 900 },
  serviceWorkers = 'block',
) {
  const context = await browser.newContext({
    viewport,
    serviceWorkers,
  })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  try {
    if (persona) {
      const response = await context.request.post(
        `${hub.origin}/api/auth/login`,
        {
          data: {
            email: hub.personas[persona].email,
            password: hub.personas[persona].password,
          },
        },
      )
      assert.equal(response.status(), 200)
    }
    await run(page, context)
    assert.deepEqual(pageErrors, [], 'The page must not raise uncaught errors.')
  } catch (error) {
    throw new Error(
      `${error.message}\nBrowser errors: ${pageErrors.join('; ')}\nHeadings: ${await page.locator('h1,h2').allTextContents()}`,
      { cause: error },
    )
  } finally {
    await context.close()
  }
}
