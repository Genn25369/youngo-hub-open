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

const day = 24 * 60 * 60 * 1000
function seed() {
  const now = Date.now()
  return [
    {
      id: 'n1',
      category: 'announcement',
      title: 'First update',
      body: 'Body one',
      createdAt: new Date(now - 3600e3).toISOString(),
      readAt: null,
    },
    {
      id: 'n2',
      category: 'deadline',
      title: 'Second update',
      body: 'Body two',
      createdAt: new Date(now - day).toISOString(),
      readAt: new Date(now).toISOString(),
    },
    {
      id: 'n3',
      category: 'policy_news',
      title: 'Third update',
      body: 'Body three',
      createdAt: new Date(now - 5 * day).toISOString(),
      readAt: null,
    },
  ].map((item) => ({ ...item, actionUrl: '/', archivedAt: null }))
}

async function mockInbox(page) {
  const state = { items: seed(), calls: [] }
  const counts = () => ({
    unread: state.items.filter((i) => !i.readAt && !i.archivedAt).length,
    urgent: 0,
  })
  const visible = () => state.items.filter((i) => !i.archivedAt)
  await page.route('**/api/member/notifications**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const p = url.pathname.replace('/api/member', '')
    const body = req.postDataJSON?.() || {}
    state.calls.push(req.method() + ' ' + p + ' ' + JSON.stringify(body))
    const json = (data, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(data),
      })
    if (p === '/notifications' && req.method() === 'GET')
      return json({ items: visible(), ...counts() })
    if (p === '/notifications/unread-count') return json(counts())
    if (p === '/notifications/read') {
      for (const i of state.items)
        if (body.all || body.ids?.includes(i.id))
          i.readAt ||= new Date().toISOString()
      return json({ ok: true, ...counts() })
    }
    if (p === '/notifications/unread') {
      for (const i of state.items) if (body.ids?.includes(i.id)) i.readAt = null
      return json({ ok: true, ...counts() })
    }
    const m = p.match(/^\/notifications\/([^/]+)\/(archive|unarchive)$/)
    if (m) {
      const item = state.items.find((i) => i.id === m[1])
      if (!item) return json({ error: { code: 'not_found' } }, 404)
      if (m[2] === 'archive') {
        item.archivedAt = new Date().toISOString()
        item.readAt ||= item.archivedAt
      } else {
        item.archivedAt = null
        if (body.restoreUnread) item.readAt = null
      }
      return json({ ok: true, ...counts() })
    }
    return route.fallback()
  })
  return state
}

async function drag(page, locator, dx, dy = 0, { hold = false } = {}) {
  const box = await locator.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let step = 1; step <= 10; step++) {
    await page.mouse.move(x + (dx * step) / 10, y + (dy * step) / 10)
  }
  if (!hold) await page.mouse.up()
  return { x, y }
}

const rowFor = (page, title) =>
  page.locator('.notifSwipe', { has: page.getByText(title, { exact: true }) })

test('phone sheet: swipe right toggles read, swipe left dismisses with undo', async () => {
  await withHubPage(
    hub,
    browser,
    async (page) => {
      const state = await mockInbox(page)
      await page.goto(hub.origin + '/')
      await page.locator('.notifBellIcon').click()
      const sheet = page.locator('.notifPopover.is-sheet')
      await sheet.waitFor()
      await rowFor(page, 'First update').waitFor()

      // Partial swipe right reveals the read action without committing.
      const first = rowFor(page, 'First update')
      await drag(page, first.locator('.notifBody'), 70, 0, { hold: true })
      const mid = await first
        .locator('.notifSwipeFront')
        .evaluate((el) => el.style.transform)
      assert.match(mid, /translate3d\((?!0px)/)
      await page.mouse.up()
      await page.waitForTimeout(400)
      assert.ok(await first.evaluate((el) => el.classList.contains('is-open')))
      assert.ok(!state.calls.some((c) => c.includes('/read')))

      // Full swipe right marks it read.
      await drag(page, first.locator('.notifBody'), 260)
      await page.waitForTimeout(400)
      assert.ok(
        state.calls.some((c) => c.startsWith('POST /notifications/read')),
      )
      assert.ok(state.items[0].readAt)

      // Full swipe right again marks it unread.
      await drag(page, first.locator('.notifBody'), 260)
      await page.waitForTimeout(400)
      assert.ok(
        state.calls.some((c) => c.startsWith('POST /notifications/unread')),
      )
      assert.equal(state.items[0].readAt, null)

      // Vertical movement does not trigger a swipe.
      await drag(page, first.locator('.notifBody'), 6, 60)
      await page.waitForTimeout(300)
      assert.ok(
        !(await first.evaluate((el) => el.classList.contains('is-open'))),
      )

      // Full swipe left dismisses and offers undo.
      await drag(page, first.locator('.notifBody'), -280)
      const toast = page.locator('.notifUndoToast')
      await toast.waitFor()
      assert.ok(state.items[0].archivedAt)
      assert.equal(await rowFor(page, 'First update').count(), 0)
      await toast.getByRole('button', { name: 'Undo' }).click()
      await rowFor(page, 'First update').waitFor()
      assert.equal(state.items[0].archivedAt, null)
      assert.equal(
        state.items[0].readAt,
        null,
        'undo restores the unread state',
      )

      // Drag the sheet handle down to close.
      await drag(page, sheet.locator('.notifSheetGrab'), 0, 220)
      await sheet.waitFor({ state: 'detached' })
    },
    'operator',
    { width: 390, height: 844 },
  )
})

test('desktop keeps the anchored dropdown and button alternatives', async () => {
  await withHubPage(
    hub,
    browser,
    async (page) => {
      const state = await mockInbox(page)
      await page.goto(hub.origin + '/')
      await page.locator('.notifBellNav').click()
      const popover = page.locator('.notifPopover')
      await popover.waitFor()
      assert.equal(await page.locator('.notifPopover.is-sheet').count(), 0)
      await popover
        .getByRole('button', { name: 'Mark as unread: Second update' })
        .click()
      await page.waitForTimeout(200)
      assert.equal(state.items[1].readAt, null)
      await popover
        .getByRole('button', { name: 'Archive: Third update' })
        .click()
      await page.locator('.notifUndoToast').waitFor()
      assert.ok(state.items[2].archivedAt)
    },
    'operator',
  )
})
