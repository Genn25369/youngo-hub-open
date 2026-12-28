import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { before, after, test } from 'node:test'
import { chromium } from 'playwright'
import { startTestHub } from '../../scripts/ci/runtime.mjs'
import { withHubPage } from './page.mjs'

let hub, browser
const body = `role-${randomUUID().slice(0, 8)}`
const title = `Review the summaries ${body}`

before(async () => {
  hub = await startTestHub()
  browser = await chromium.launch({ headless: true })
  await hub.pool.query(
    "INSERT INTO platform_bodies(id,name,kind) VALUES($1,'Synthetic policy team','operational_team')",
    [body],
  )
  await hub.pool.query(
    `INSERT INTO constituency_role_claims(account_id,kind,title,body_slug,body_label,origin,status,confirmed_at)
     VALUES($1,'liaison','Synthetic liaison',$2,'Synthetic policy team','body_request','confirmed',now())`,
    [hub.personas.member.id, body],
  )
})
after(async () => {
  await browser?.close()
  await hub?.pool.query('DELETE FROM platform_tasks WHERE body_id=$1', [body])
  await hub?.pool.query(
    'DELETE FROM constituency_role_claims WHERE body_slug=$1',
    [body],
  )
  await hub?.pool.query('DELETE FROM platform_bodies WHERE id=$1', [body])
  await hub?.close()
})

test('an administrator sends a task to a confirmed role-holder, who completes it', async () => {
  await withHubPage(
    hub,
    browser,
    async (page) => {
      await page.goto(`${hub.origin}/work`)
      await page.getByRole('button', { name: 'Add a task' }).click()
      await page
        .getByLabel('Body', { exact: true })
        .selectOption({ label: 'Synthetic policy team' })
      // Only people with a current role can be chosen, and one is required.
      const owner = page.getByLabel('Owner', { exact: true })
      assert.deepEqual(await owner.locator('option').allTextContents(), [
        'Synthetic member',
      ])
      await page.getByLabel(/^Title/).fill(title)
      await page.getByRole('button', { name: 'Save task' }).click()
      await page.getByRole('heading', { name: title }).waitFor()
    },
    'operator',
  )
  await withHubPage(
    hub,
    browser,
    async (page) => {
      await page.goto(`${hub.origin}/work`)
      const card = page.locator('article').filter({
        has: page.getByRole('heading', { name: title }),
      })
      await card.getByRole('button', { name: 'Update task' }).click()
      const owner = page.getByLabel('Owner', { exact: true })
      assert.equal(await owner.inputValue(), hub.personas.member.id)
      await page.getByLabel('Status', { exact: true }).selectOption('done')
      await page.getByRole('button', { name: 'Save task' }).click()
      await page.getByText('Saved.', { exact: true }).waitFor()
      await page.getByRole('button', { name: 'Completed' }).click()
      await page.getByRole('heading', { name: title }).waitFor()
      const { content, width } = await page.evaluate(() => ({
        content: document.documentElement.scrollWidth,
        width: innerWidth,
      }))
      assert.ok(content <= width + 1)
    },
    'member',
    { width: 390, height: 844 },
  )
  // Someone without a role sees none of it.
  await withHubPage(
    hub,
    browser,
    async (page) => {
      await page.goto(`${hub.origin}/work`)
      await page.getByText(/No active tasks for you or your teams/).waitFor()
      assert.equal(
        await page.getByRole('button', { name: 'Add a task' }).count(),
        0,
      )
    },
    'editor',
  )
})
