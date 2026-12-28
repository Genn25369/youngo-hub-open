import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

// Exercise real pages with synthetic HTTP responses; no database or live writes.
// Start Vite first. REVIEW_ORIGIN can select a different local development port.
const origin = process.env.REVIEW_ORIGIN || 'http://127.0.0.1:5173'
const output = '_artifact_work/adaptation-review'
const adaptation = JSON.parse(
  await readFile(
    new URL('../../data/wg-sections/adaptation.json', import.meta.url),
    'utf8',
  ),
)
const fixture = `<!doctype html><html lang="en"><head>
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Adaptation WG review — synthetic data</title>
</head><body><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh';
RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => (type) => type;
window.__vite_plugin_react_preamble_installed__ = true;
</script><script type="module">
import React from '/node_modules/.vite/deps/react.js';
import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
import '/src/styles/tokens.css'; import '/src/styles/app.css';
import { GroupDetail } from '/src/pages/GroupDetail.jsx';
import { Workspace } from '/src/pages/Workspace.jsx';
const params = new URLSearchParams(location.search);
ReactDOM.createRoot(document.getElementById('root')).render(
  React.createElement('main', {style:{maxWidth:'1120px',margin:'24px auto',padding:'0 16px'}},
    React.createElement(params.get('view') === 'workspace' ? Workspace : GroupDetail, {slug: params.get('slug') || 'adaptation'})
  )
);
</script></body></html>`

await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === 'win32' ? { channel: 'msedge' } : {}),
})
const results = []
try {
  for (const width of [320, 390, 768, 1280]) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({
        viewport: { width, height: 1000 },
        serviceWorkers: 'block',
      })
      const page = await context.newPage()
      const errors = []
      const writes = []
      let unlocked = true
      page.on('pageerror', (error) => errors.push(error.message))
      await page.addInitScript((theme) => {
        document.addEventListener(
          'DOMContentLoaded',
          () => {
            document.documentElement.dataset.theme = theme
          },
          { once: true },
        )
      }, theme)
      await page.route('**/__adaptation-review*', (route) =>
        route.fulfill({ contentType: 'text/html', body: fixture }),
      )
      await page.route('**/api/**', (route) => {
        const request = route.request()
        const pathname = new URL(request.url()).pathname
        if (request.method() !== 'GET') {
          writes.push({ pathname, body: request.postDataJSON() })
          unlocked = true
          return route.fulfill({ json: { ok: true } })
        }
        if (pathname.startsWith('/api/groups/'))
          return route.fulfill({
            json: {
              ...adaptation,
              resources: [],
              slug: pathname.split('/').at(-1),
              events: [],
              submissions: [],
              workspaceResourcesLocked: !unlocked,
            },
          })
        if (pathname.startsWith('/api/member/workspace/'))
          return route.fulfill({
            json: {
              progress: {
                presentation_ok: unlocked,
                rules_ok: unlocked,
                status: 'active',
              },
              activities: [],
            },
          })
        if (pathname.endsWith('/briefing'))
          return route.fulfill({ json: { version: null } })
        return route.fulfill({ json: { items: [] } })
      })
      const noOverflow = async (label) => {
        assert.equal(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth >
              document.documentElement.clientWidth,
          ),
          false,
          `${width} ${theme}: ${label} overflows`,
        )
      }
      await page.goto(`${origin}/__adaptation-review`)
      await page.locator('.adaptationHero').waitFor()
      assert.equal(
        await page
          .getByRole('link', { name: 'Rewatch the introduction' })
          .getAttribute('href'),
        '/workspace/adaptation?onboarding=1',
      )
      assert.equal(await page.locator('.adaptationTrack').count(), 2)
      await noOverflow('group page')
      await page.screenshot({
        path: `${output}/group-${width}-${theme}.png`,
        fullPage: true,
      })
      await page.locator('.adaptationTrack summary').first().focus()
      await page.keyboard.press('Enter')
      assert.equal(
        await page
          .locator('.adaptationTrack details')
          .first()
          .getAttribute('open'),
        '',
      )
      await noOverflow('expanded notes')

      await page.goto(
        `${origin}/__adaptation-review?view=workspace&onboarding=1`,
      )
      await page.getByRole('button', { name: 'Hide onboarding' }).waitFor()
      assert.match(
        await page.locator('#wg-course-progress').textContent(),
        /01\s*\/\s*05/,
      )
      await page.getByRole('button', { name: 'Next slide' }).click()
      assert.match(
        await page.locator('#wg-course-progress').textContent(),
        /02\s*\/\s*05/,
      )
      await noOverflow('replay slide')
      await page.screenshot({
        path: `${output}/replay-${width}-${theme}.png`,
        fullPage: true,
      })
      await page.getByRole('button', { name: 'Hide onboarding' }).click()
      await page.getByRole('button', { name: 'Rewatch onboarding' }).click()
      assert.match(
        await page.locator('#wg-course-progress').textContent(),
        /01\s*\/\s*05/,
      )
      for (let i = 0; i < 4; i++) {
        await page.getByRole('button', { name: 'Next slide' }).click()
        await noOverflow(`slide ${i + 2}`)
        await page.screenshot({
          path: `${output}/slide-${i + 2}-${width}-${theme}.png`,
          fullPage: true,
        })
      }
      assert.equal(
        writes.length,
        0,
        'replay must never change onboarding acceptance',
      )

      // A group without a course can still reopen its prose introduction/rules.
      await page.goto(
        `${origin}/__adaptation-review?view=workspace&slug=ace&onboarding=1`,
      )
      await page
        .locator('#workspace-onboarding-replay .workspaceIntroduction')
        .waitFor()
      assert.equal(writes.length, 0)

      // First-time users must explicitly confirm both checks before saving.
      unlocked = false
      await page.goto(`${origin}/__adaptation-review?view=workspace`)
      const unlock = page.getByRole('button', { name: 'Unlock workspace' })
      await unlock.waitFor()
      assert.equal(await unlock.isDisabled(), true)
      const introduction = page.getByRole('checkbox', {
        name: /Finish the introduction/,
      })
      assert.equal(await introduction.isDisabled(), true)
      for (let i = 0; i < 4; i++)
        await page.getByRole('button', { name: 'Next slide' }).click()
      await page
        .getByRole('checkbox', { name: 'I have read the group introduction.' })
        .check()
      assert.equal(await unlock.isDisabled(), true)
      await page.getByRole('checkbox', { name: /I agree to follow/ }).check()
      assert.equal(await unlock.isDisabled(), false)
      await noOverflow('first-time onboarding')
      await unlock.click()
      await page.getByRole('heading', { name: 'Workspace unlocked' }).waitFor()
      assert.deepEqual(writes, [
        {
          pathname: '/api/member/workspace/adaptation/onboard',
          body: { presentationOk: true, rulesOk: true },
        },
      ])
      assert.deepEqual(errors, [])
      results.push({ width, theme, passed: true })
      await context.close()
    }
  }
  await writeFile(`${output}/results.json`, JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results, null, 2))
} finally {
  await browser.close()
}
