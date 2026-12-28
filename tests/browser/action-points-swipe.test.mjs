import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { chromium } from 'playwright'
import { startTestHub } from '../../scripts/ci/runtime.mjs'

let hub, browser

before(async () => {
  hub = await startTestHub()
  browser = await chromium.launch({ headless: true })
  for (const n of [1, 2, 3]) {
    const key = 'ap-swipe-call-' + n + '-' + Date.now()
    const payload = {
      slug: key,
      title: 'Call for swipe test ' + n,
      body: 'Deadline: 30 December 2099, 23:59 CET',
    }
    const rev = await hub.pool.query(
      "INSERT INTO hub_content_revisions(content_type,content_key,payload,status,created_by) VALUES('announcement',$3,$1,'published',$2) RETURNING id",
      [payload, hub.personas.operator.id, key],
    )
    await hub.pool.query(
      "INSERT INTO hub_content_publications(content_type,content_key,payload,revision_id,published_by) VALUES('announcement',$4,$1,$2,$3)",
      [payload, rev.rows[0].id, hub.personas.operator.id, key],
    )
  }
})
after(async () => {
  await browser?.close()
  await hub?.close()
})

async function touchDrag(page, locator, dx, steps = 12, stepDelay = 16) {
  // Keep the touch point clear of the fixed bottom navigation.
  await locator.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(150)
  const box = await locator.boundingBox()
  const x0 = box.x + box.width * 0.5
  const y0 = box.y + box.height * 0.5
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: x0, y: y0 }],
  })
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x0 + (dx * i) / steps, y: y0 }],
    })
    await page.waitForTimeout(stepDelay)
  }
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  })
  await cdp.detach()
}

async function openPage(run) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
  })
  const login = await context.request.post(hub.origin + '/api/auth/login', {
    data: {
      email: hub.personas.member.email,
      password: hub.personas.member.password,
    },
  })
  assert.equal(login.status(), 200)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(hub.origin + '/action-points', { waitUntil: 'networkidle' })
    await page.getByText('Call for swipe test 1').first().waitFor()
    await run(page)
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
}

const rowFor = (page, n) =>
  page.locator('li.apSwipe', { hasText: 'Call for swipe test ' + n })

test('swipe right past the threshold marks done, and Undo brings it back', async () => {
  await openPage(async (page) => {
    const row = rowFor(page, 1)
    await touchDrag(page, row.locator('.apSwipeFront'), 200)
    await page.getByText('Done (1)').waitFor()
    // The done row moves into the collapsed Done (n) section.
    assert.equal(
      await row
        .locator('xpath=ancestor::details[contains(@class,"apDone")]')
        .count(),
      1,
      'done row leaves the open groups',
    )
    const toast = page.locator('.apUndo')
    await toast.waitFor()
    assert.match(await toast.innerText(), /Done/)
    await toast.getByRole('button', { name: 'Undo' }).click()
    await row.waitFor()
    assert.equal(
      await page.getByRole('dialog').count(),
      0,
      'no sheet after a drag',
    )
  })
})

test('swipe left past the threshold archives, shows Archived (n), and Undo restores', async () => {
  await openPage(async (page) => {
    const row = rowFor(page, 2)
    await touchDrag(page, row.locator('.apSwipeFront'), -200)
    const archived = page.locator('details.apArchived summary')
    await archived.waitFor()
    assert.equal(await archived.innerText(), 'Archived (1)')
    const toast = page.locator('.apUndo')
    await toast.waitFor()
    assert.match(await toast.innerText(), /Archived/)
    await toast.getByRole('button', { name: 'Undo' }).click()
    await row.waitFor()
    await page.reload({ waitUntil: 'networkidle' })
    await row.waitFor()
  })
})

test('a short swipe springs back and changes nothing', async () => {
  await openPage(async (page) => {
    const row = rowFor(page, 3)
    await touchDrag(page, row.locator('.apSwipeFront'), 70, 12, 40)
    await page.waitForTimeout(400)
    assert.equal(await row.count(), 1)
    const transform = await row
      .locator('.apSwipeFront')
      .evaluate((el) => getComputedStyle(el).transform)
    assert.ok(
      transform === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(transform),
      'row sprang back: ' + transform,
    )
    assert.equal(await page.locator('details.apArchived').count(), 0)
    assert.equal(await page.getByRole('dialog').count(), 0)
  })
})

test('the bottom sheet offers Archive without swiping', async () => {
  await openPage(async (page) => {
    const row = rowFor(page, 3)
    await row.locator('button.apRowMain').click()
    const sheet = page.getByRole('dialog')
    await sheet.waitFor()
    await sheet.getByRole('button', { name: 'Archive', exact: true }).click()
    await page.locator('details.apArchived summary').waitFor()
    await page.locator('.apUndo').getByRole('button', { name: 'Undo' }).click()
    await row.waitFor()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    assert.equal(overflow, false)
  })
})
