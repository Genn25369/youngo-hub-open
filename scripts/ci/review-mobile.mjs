import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

// Start Vite separately with `npm run dev`. This review uses synthetic content
// and the real React components/styles; it never connects to a Hub database.
const origin = process.env.REVIEW_ORIGIN || 'http://127.0.0.1:5173'
const output = '_artifact_work/mobile-review'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === 'win32' ? { channel: 'msedge' } : {}),
})
const results = []
const fixture = `<!doctype html><html lang="en"><head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mobile component review — synthetic content</title>
</head><body><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh';
RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {};
window.$RefreshSig$ = () => (type) => type;
window.__vite_plugin_react_preamble_installed__ = true;
</script><script type="module">
import React from '/node_modules/.vite/deps/react.js';
import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
import '/src/styles/tokens.css';
import '/src/styles/app.css';
import { EventCard, GroupCard, SubmissionCard } from '/src/components/cards.jsx';
import { FilterChip, FilterPill } from '/src/components/ui.jsx';
const h = React.createElement;
const group = {slug:'adaptation',name:'Adaptation and climate-resilient development',focusLine:'Prepare youth contributions and coordinate working-group meetings across regions.'};
ReactDOM.createRoot(document.getElementById('root')).render(h('div',{className:'shell'},
  h('main',{className:'content homePage', style:{paddingTop:'24px'}},
    h('h1',{className:'pageTitle'},'Mobile layout review'),
    h('div',{className:'dashboardCardGrid',style:{marginTop:'24px'}},
      h(EventCard,{event:{slug:'synthetic-call',title:'Working-group coordination meeting on adaptation and climate-resilient development ahead of COP31',type:'wg_call',wg:group,startsAt:'2026-11-02T15:00:00Z'}}),
      h(GroupCard,{group,actionLabel:'Continue workspace setup',statusLabel:'Finish your working-group setup'}),
      h(SubmissionCard,{sub:{slug:'synthetic-submission',title:'Youth priorities for the global goal on adaptation and international climate negotiations',wg:group,status:'open',deadlineAt:'2026-11-02T15:00:00Z'}})
    ),
    h('div',{className:'card stack',style:{marginTop:'24px'}},
      h('h2',null,'Filters and forms'),
      h('div',{className:'pillRow'},h(FilterPill,{state:'neutral'},group.name)),
      h(FilterChip,{onClick:()=>{}},'International climate negotiations and implementation'),
      h('label',{className:'field'},h('span',null,'Search resources'),h('input',{className:'input',placeholder:'Search working groups and resources'})),
      h('button',{className:'btn btn-primary btn-sm'},'Review the working-group contributions and continue'),
      h('p',{className:'entityCardSummary'},'Read the complete review instructions and coordinate the next contribution with members of your working group. Longer descriptions need enough space to remain readable on a narrow phone.')
    )
  )
));
</script></body></html>`

try {
  for (const width of [320, 360, 375, 390, 430, 560, 768, 900, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      deviceScaleFactor: width < 768 ? 3 : 1,
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => {
      errors.push(error.message)
      console.error(error.message)
    })
    await page.route('**/__mobile-review', (route) =>
      route.fulfill({ contentType: 'text/html', body: fixture }),
    )
    await page.goto(`${origin}/__mobile-review`)
    await page.locator('.entityCard').first().waitFor()
    for (const textScale of width === 320 || width === 390 ? [1, 2] : [1]) {
      await page.evaluate((scale) => {
        document.documentElement.style.fontSize = `${16 * scale}px`
      }, textScale)
      const metrics = await page.evaluate(() => {
        const controls = [
          ...document.querySelectorAll('.btn,.pill,.chip,.input'),
        ]
        const overflowing = [
          ...document.querySelectorAll('main, .card, .pill, .chip, .btn'),
        ]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => ({
            className: el.className,
            text: el.textContent.slice(0, 80),
          }))
        return {
          pageOverflow:
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth,
          overflowing,
          inputSize: parseFloat(
            getComputedStyle(document.querySelector('.input')).fontSize,
          ),
          titleSize: parseFloat(
            getComputedStyle(document.querySelector('.entityCard h3')).fontSize,
          ),
          clippedTitles: [
            ...document.querySelectorAll('.entityCard h3'),
          ].filter((el) => el.scrollHeight > el.clientHeight + 1).length,
          shortControls: controls.filter(
            (el) =>
              el.matches('button,input') &&
              el.getBoundingClientRect().height < 44,
          ).length,
        }
      })
      results.push({ width, textScale, ...metrics })
      await page.screenshot({
        path: `${output}/${width}-${textScale}x.png`,
        fullPage: true,
        scale: 'css',
      })
    }
    assert.deepEqual(errors, [], 'Fixture must render without browser errors')
    await context.close()
  }
  // Check the real signed-out member desk as well as isolated components.
  for (const width of [320, 375, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    await page.route('**/api/**', (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: '{"error":{"message":"Synthetic signed-out session"}}',
      }),
    )
    await page.goto(origin)
    await page.locator('.platformAuth .input').first().waitFor()
    const metrics = await page.evaluate(() => ({
      pageOverflow:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
      inputSize: parseFloat(
        getComputedStyle(document.querySelector('.platformAuth .input'))
          .fontSize,
      ),
    }))
    results.push({ page: 'member desk', width, ...metrics })
    await page.screenshot({
      path: `${output}/member-desk-${width}.png`,
      fullPage: true,
      scale: 'css',
    })
    await page.close()
  }
  // Render the full member home with local HTTP fixtures, including the shell
  // and countdown. These responses grant no access to any real service.
  for (const width of [320, 390, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/api/**', (route) => {
      const path = new URL(route.request().url()).pathname
      const group = {
        slug: 'adaptation',
        name: 'Adaptation and climate-resilient development',
        focusLine:
          'Coordinate youth contributions and working-group meetings across regions.',
      }
      const data = {
        '/api/auth/me': {
          account: {
            id: 'synthetic-mobile-review',
            name: 'Mobile reviewer',
            role: 'member',
            isVerified: true,
          },
        },
        '/api/member/access': {
          capabilities: [],
          teamRoles: [],
          wgAssignments: [],
        },
        '/api/groups': { items: [group] },
        '/api/member/workspace': {
          items: [
            { wg_slug: group.slug, presentation_ok: true, rules_ok: true },
          ],
        },
        '/api/feed': {
          closing: [],
          pinned: [],
          coys: [],
          week: [
            {
              slug: 'synthetic-call',
              title:
                'Working-group coordination meeting on adaptation and climate-resilient development ahead of COP31',
              type: 'wg_call',
              wg: group,
              startsAt: '2026-11-02T15:00:00Z',
            },
          ],
        },
      }[path] || { items: [] }
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(data),
      })
    })
    await page.goto(origin)
    await page.locator('.homeAgenda .agendaFeed').waitFor()
    await page.locator('.groupCard').waitFor()
    const metrics = await page.evaluate(() => ({
      pageOverflow:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    }))
    results.push({ page: 'member home', width, ...metrics })
    await page.screenshot({
      path: `${output}/member-home-${width}.png`,
      fullPage: true,
      scale: 'css',
    })
    const appearance = () =>
      page.getByRole('group', { name: 'Appearance' }).filter({ visible: true })
    const openNavigation = async () => {
      if (width <= 900)
        await page.getByRole('button', { name: 'Open navigation menu' }).click()
    }
    await openNavigation()
    await appearance()
      .getByRole('button', { name: 'Dark', exact: true })
      .click()
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
    await page.screenshot({
      path: `${output}/appearance-dark-${width}.png`,
      fullPage: true,
      scale: 'css',
    })
    await page.reload()
    await page.locator('.homeAgenda .agendaFeed').waitFor()
    assert.equal(
      await page.locator('html').getAttribute('data-theme'),
      'dark',
      'Appearance must survive a reload',
    )
    await openNavigation()
    const light = appearance().getByRole('button', {
      name: 'Light',
      exact: true,
    })
    await light.focus()
    await page.keyboard.press('Space')
    await page.waitForFunction(
      () => document.documentElement.dataset.theme === 'light',
    )
    assert.equal(await light.getAttribute('aria-pressed'), 'true')
    assert.equal(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      ),
      false,
    )
    assert.deepEqual(
      errors,
      [],
      'Member home must render without browser errors',
    )
    await page.close()
  }
  await writeFile(`${output}/results.json`, JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results, null, 2))
  for (const result of results) {
    assert.equal(
      result.pageOverflow,
      false,
      `Page overflow at ${result.width}px`,
    )
    if (result.width <= 900) {
      if (result.inputSize !== undefined) {
        assert.ok(
          result.inputSize >= 16,
          `Input below 16px at ${result.width}px`,
        )
      }
      assert.equal(
        result.clippedTitles || 0,
        0,
        `Clipped title at ${result.width}px`,
      )
      assert.equal(
        result.shortControls || 0,
        0,
        `Small touch target at ${result.width}px`,
      )
    }
    assert.deepEqual(
      result.overflowing || [],
      [],
      `Component overflow at ${result.width}px`,
    )
  }
} finally {
  await browser.close()
}
