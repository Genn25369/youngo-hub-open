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

test('profile editor and inbox controls fit small screens and desktop', async () => {
  await withPage(async (page) => {
    for (const path of ['/profile', '/notifications', '/directory']) {
      await page.goto(hub.origin + path)
      const controls = page.locator(
        {
          '/profile': '.profileVisibilityChecks',
          '/notifications': '.notifToolbar',
          '/directory': '.workingGroupContactCopy',
        }[path],
      )
      await controls.first().waitFor()
      for (const width of [320, 390, 768, 1316]) {
        await page.setViewportSize({ width, height: 620 })
        const fits = await page.evaluate(() => {
          const root = document.documentElement
          return root.scrollWidth <= root.clientWidth
        })
        assert.ok(fits, path + ' overflows at ' + width)
        if (path === '/profile') {
          const columns = await controls.evaluate(
            (el) =>
              new Set([...el.children].map((child) => child.offsetLeft)).size,
          )
          assert.equal(columns, width < 768 ? 1 : 2)
        }
      }
    }
  }, 'operator')
})

async function installProfileReadRecovery(page, path, result) {
  let reads = 0
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  await page.route(`**/api${path}`, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const read = ++reads
    if (read === 2) await gate
    await route.fulfill({
      status: read === 2 ? 503 : 200,
      contentType: 'application/json',
      body: JSON.stringify(
        read === 2
          ? { error: { message: 'Synthetic profile-section outage' } }
          : result(read),
      ),
    })
  })
  return { release }
}

test('profile feedback refresh hides old reports and recovers to a verified empty list', async () => {
  await withPage(
    async (page) => {
      const title = 'Synthetic private feedback report'
      const recovery = await installProfileReadRecovery(
        page,
        '/member/feedback/mine',
        (read) => ({
          items:
            read === 1
              ? [
                  {
                    id: 'synthetic-feedback',
                    title,
                    kind: 'bug',
                    status: 'new',
                    pagePath: '/profile',
                  },
                ]
              : [],
        }),
      )
      try {
        await page.goto(`${hub.origin}/profile`)
        const section = page.locator('section').filter({
          has: page.getByRole('heading', {
            name: 'Your feedback',
            exact: true,
          }),
        })
        await section.getByText(title, { exact: true }).waitFor()
        const refresh = section.getByRole('button', {
          name: 'Refresh feedback',
          exact: true,
        })
        await refresh.click()
        await section
          .getByText('Loading your feedback…', { exact: true })
          .waitFor()
        assert.equal(await refresh.isDisabled(), true)
        assert.equal(await section.getByText(title, { exact: true }).count(), 0)
        recovery.release()
        const retry = section.getByRole('button', {
          name: 'Retry',
          exact: true,
        })
        await retry.waitFor()
        assert.equal(
          await section.getByText('No reports yet', { exact: true }).count(),
          0,
        )
        await retry.focus()
        await page.keyboard.press('Enter')
        await section.getByText('No reports yet', { exact: true }).waitFor()
        assert.equal(await section.getByText(title, { exact: true }).count(), 0)
      } finally {
        recovery.release()
      }
    },
    'member',
    { width: 390, height: 844 },
  )
})

test('profile editor preserves unsaved and newer edits through read recovery and delayed saves', async () => {
  await withPage(
    async (page) => {
      const recovery = await installProfileReadRecovery(
        page,
        '/member/profile',
        () => ({
          profile: {
            displayName: 'Synthetic stored profile',
            headline: '',
            bio: '',
            pronouns: '',
            expertiseTags: [],
            directoryVisibility: 'private',
          },
        }),
      )
      let releaseSave
      const saveGate = new Promise((resolve) => {
        releaseSave = resolve
      })
      let submitted
      await page.route('**/api/member/profile', async (route) => {
        if (route.request().method() !== 'PATCH') return route.fallback()
        submitted = route.request().postDataJSON()
        await saveGate
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ profile: submitted }),
        })
      })
      try {
        await page.goto(`${hub.origin}/profile`)
        const editor = page.getByRole('region', {
          name: 'Member profile settings',
          exact: true,
        })
        const name = editor.getByLabel('Display name', { exact: true })
        await name.waitFor()
        await name.fill('Synthetic unsaved profile')
        const refresh = editor.getByRole('button', {
          name: 'Refresh profile',
          exact: true,
        })
        await refresh.click()
        await editor
          .getByText('Loading your profile…', { exact: true })
          .waitFor()
        assert.equal(await refresh.isDisabled(), true)
        assert.equal(await name.count(), 0)
        recovery.release()
        const retry = editor.getByRole('button', { name: 'Retry', exact: true })
        await retry.waitFor()
        assert.equal(
          await editor
            .getByRole('button', { name: 'Save profile', exact: true })
            .count(),
          0,
        )
        await retry.focus()
        await page.keyboard.press('Enter')
        await name.waitFor()
        assert.equal(await name.inputValue(), 'Synthetic unsaved profile')
        const saving = page.waitForRequest(
          (request) =>
            request.url().endsWith('/api/member/profile') &&
            request.method() === 'PATCH',
        )
        await editor
          .getByRole('button', { name: 'Save profile', exact: true })
          .click()
        await saving
        await name.fill('Synthetic newer profile edit')
        assert.equal(await refresh.isDisabled(), true)
        releaseSave()
        await editor
          .locator('.profileSaveMessage')
          .filter({
            hasText:
              'Previous edits saved. Your newer edits still need saving.',
          })
          .waitFor()
        await name.waitFor()
        assert.equal(await name.inputValue(), 'Synthetic newer profile edit')
        assert.equal(submitted.displayName, 'Synthetic unsaved profile')
        const bounds = await page.evaluate(() => ({
          width: innerWidth,
          content: document.documentElement.scrollWidth,
        }))
        assert.ok(bounds.content <= bounds.width + 1)
      } finally {
        recovery.release()
        releaseSave()
      }
    },
    'member',
    { width: 390, height: 844 },
  )
})

test('email settings distinguish read outages and preserve newer preference edits', async () => {
  await withPage(async (page) => {
    const preferences = {
      timezone: 'UTC',
      digestDay: 1,
      digestHourUtc: 6,
      email: {
        digest: false,
        deadline: false,
        announcement: false,
        group_mail: true,
      },
      deliveryConfigured: true,
      emailVerified: true,
    }
    const recovery = await installProfileReadRecovery(
      page,
      '/member/notifications/preferences',
      () => preferences,
    )
    let releaseSave, submitted
    const saveGate = new Promise((resolve) => {
      releaseSave = resolve
    })
    await page.route(
      '**/api/member/notifications/preferences',
      async (route) => {
        if (route.request().method() !== 'PATCH') return route.fallback()
        submitted = route.request().postDataJSON()
        await saveGate
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ preferences: submitted }),
        })
      },
    )
    try {
      await page.goto(`${hub.origin}/profile`)
      const section = page.getByRole('region', {
        name: 'Email notification settings',
        exact: true,
      })
      const digest = section.getByRole('checkbox', { name: /Weekly digest/ })
      const deadline = section.getByRole('checkbox', {
        name: /Deadline reminders/,
      })
      await digest.check()
      await section.getByLabel('Digest day', { exact: true }).selectOption('4')
      const refresh = section.getByRole('button', {
        name: 'Refresh email preferences',
        exact: true,
      })
      await refresh.click()
      await section
        .getByText('Loading email preferences…', { exact: true })
        .waitFor()
      assert.equal(await digest.count(), 0)
      assert.equal(await refresh.isDisabled(), true)
      recovery.release()
      const retry = section.getByRole('button', { name: 'Retry', exact: true })
      await retry.waitFor()
      assert.equal(
        await section
          .getByText(
            'Email delivery is not configured for this Hub deployment yet.',
            { exact: true },
          )
          .count(),
        0,
      )
      assert.equal(
        await section
          .getByRole('button', { name: 'Send verification email', exact: true })
          .count(),
        0,
      )
      await retry.focus()
      await page.keyboard.press('Enter')
      await digest.waitFor()
      assert.equal(await digest.isChecked(), true)
      assert.equal(
        await section.getByLabel('Digest day', { exact: true }).inputValue(),
        '4',
      )
      const saving = page.waitForRequest(
        (request) =>
          request.url().endsWith('/api/member/notifications/preferences') &&
          request.method() === 'PATCH',
      )
      await section
        .getByRole('button', { name: 'Save email preferences', exact: true })
        .click()
      await saving
      await deadline.check()
      releaseSave()
      await section
        .getByText(
          'Previous preferences saved. Your newer edits still need saving.',
          { exact: true },
        )
        .waitFor()
      await deadline.waitFor()
      assert.equal(await deadline.isChecked(), true)
      assert.equal(submitted.email.deadline, false)
      assert.equal(submitted.email.digest, true)
    } finally {
      recovery.release()
      releaseSave()
    }
  }, 'member')
})

test('organisation reads recover independently and clear stale request choices', async () => {
  await withPage(async (page) => {
    const seats = await installProfileReadRecovery(
      page,
      '/member/ngo/affiliations',
      (read) => ({
        items:
          read === 1
            ? [
                {
                  id: 'synthetic-seat',
                  orgAccountId: 'synthetic-current-org',
                  organizationName: 'Synthetic confirmed organisation',
                  status: 'active',
                },
              ]
            : [],
      }),
    )
    const choices = await installProfileReadRecovery(
      page,
      '/member/ngo/organisations',
      () => ({
        items: [
          {
            id: 'synthetic-choice',
            name: 'Synthetic available organisation',
            country: 'Switzerland',
          },
        ],
      }),
    )
    try {
      await page.goto(`${hub.origin}/profile`)
      const section = page.getByRole('region', {
        name: 'Your organisation',
        exact: true,
      })
      const picker = section.getByRole('combobox', {
        name: 'Organisation',
        exact: true,
      })
      await section
        .getByText('Synthetic confirmed organisation', { exact: true })
        .waitFor()
      await picker.click()
      await section
        .getByRole('option', {
          name: 'Synthetic available organisation — Switzerland',
          exact: true,
        })
        .click()
      const send = section.getByRole('button', {
        name: 'Send request',
        exact: true,
      })
      assert.equal(await send.isDisabled(), false)
      await section
        .getByRole('button', { name: 'Refresh organisations', exact: true })
        .click()
      await section
        .getByText('Loading organisation choices…', { exact: true })
        .waitFor()
      assert.equal(await picker.count(), 0)
      assert.equal(
        await section
          .getByText('Synthetic confirmed organisation', { exact: true })
          .count(),
        1,
      )
      choices.release()
      const retry = section.getByRole('button', { name: 'Retry', exact: true })
      await retry.waitFor()
      assert.equal(
        await section
          .getByText('No other organisations are available to request.', {
            exact: true,
          })
          .count(),
        0,
      )
      await retry.focus()
      await page.keyboard.press('Enter')
      await picker.waitFor()
      assert.equal(await picker.inputValue(), '')
      assert.equal(await send.isDisabled(), true)
      const refresh = section.getByRole('button', {
        name: 'Refresh affiliations',
        exact: true,
      })
      await refresh.click()
      await section
        .getByText('Loading your affiliations…', { exact: true })
        .waitFor()
      assert.equal(await refresh.isDisabled(), true)
      assert.equal(
        await section
          .getByText('Synthetic confirmed organisation', { exact: true })
          .count(),
        0,
      )
      assert.equal(await send.count(), 0)
      seats.release()
      await retry.waitFor()
      assert.equal(
        await section
          .getByText('Not linked to an organisation', { exact: true })
          .count(),
        0,
      )
      await retry.focus()
      await page.keyboard.press('Enter')
      await section
        .getByText('Not linked to an organisation', { exact: true })
        .waitFor()
      await picker.waitFor()
      assert.equal(await send.isDisabled(), true)
    } finally {
      seats.release()
      choices.release()
    }
  }, 'member')
})

test('mobile digest preview works with delivery paused and the chosen slot persists', async () => {
  await withPage(
    async (page) => {
      page.setDefaultTimeout(8000)
      await page.goto(hub.origin + '/notifications')
      await page
        .getByRole('link', { name: 'Email preferences and weekly digest' })
        .click()
      const section = page.getByRole('region', {
        name: 'Email notification settings',
      })
      const preview = section.getByRole('button', {
        name: 'Preview weekly digest',
      })
      // The digest preview follows the groups the member joined.
      await hub.pool.query(
        `INSERT INTO wg_workspace_progress(account_id,wg_slug,status,role_in_wg)
         VALUES ($1,'finance','active','member') ON CONFLICT DO NOTHING`,
        [hub.personas.member.id],
      )
      await preview.press('Enter')
      await section
        .getByText(hub.event.title, { exact: false })
        .first()
        .waitFor()
      const digest = section.getByRole('checkbox', { name: /Weekly digest/ })
      assert.equal(await digest.isChecked(), false)
      await digest.check()
      await section.getByLabel('Digest day', { exact: true }).selectOption('4')
      await section.getByLabel('Hour (UTC)').selectOption('21')
      await section
        .getByLabel('Notification time zone')
        .selectOption('Asia/Tokyo')
      await section.getByText(/Next scheduled slot.*Friday/).waitFor()
      assert.ok(
        await section.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      )
      await section
        .getByRole('button', { name: 'Save email preferences' })
        .click()
      await section
        .getByText('Email preferences saved.', { exact: true })
        .waitFor()
      await page.reload()
      await section.getByLabel('Hour (UTC)').waitFor()
      assert.equal(await section.getByLabel('Hour (UTC)').inputValue(), '21')
      assert.equal(
        await section.getByLabel('Notification time zone').inputValue(),
        'Asia/Tokyo',
      )
      assert.equal(
        await section.getByLabel('Digest day', { exact: true }).inputValue(),
        '4',
      )
    },
    'member',
    { width: 390, height: 844 },
  )
})

test('weekly agenda, month and catalogue fit the desktop preview and mobile filters remain usable', async () => {
  await withPage(
    async (page) => {
      const fits = async (selector) => {
        const first = page.locator(selector).first()
        await first.waitFor()
        assert.ok(
          await first.evaluate(
            (el) => el.getBoundingClientRect().bottom <= innerHeight,
          ),
          selector,
        )
      }
      await page.goto(hub.origin + '/')
      await fits('.agendaFeedHead')
      await page.goto(hub.origin + '/calendar')
      await fits('.calendarMonthGrid')
      await page.setViewportSize({ width: 390, height: 844 })
      await page.locator('.calendarFilterToggle').click()
      const group = page.getByRole('button', { name: /^Working groups:/ })
      await group.click()
      assert.equal(await group.getAttribute('data-filter-state'), 'include')
      await page.getByRole('button', { name: 'Clear filters' }).click()
      assert.equal(await group.getAttribute('data-filter-state'), 'neutral')
      await page.setViewportSize({ width: 1316, height: 620 })
      await page.goto(hub.origin + '/resources')
      await fits('.resourceHubCard')
      await page.setViewportSize({ width: 320, height: 700 })
      await page.getByRole('button', { name: 'More filters' }).click()
      const checked = page.getByRole('checkbox', { name: /Only checked links/ })
      await checked.check()
      assert.ok(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      )
      await page
        .locator('.resourceHubControls')
        .getByRole('button', { name: 'Clear filters' })
        .click()
      assert.equal(await checked.isChecked(), false)
      await page.getByRole('button', { name: 'Fewer filters' }).click()
      await page.locator('.resourcePathwaySelect').selectOption('research')
      await page.locator('.resourceHubCard').first().waitFor()
    },
    'operator',
    { width: 1316, height: 620 },
  )
})

test('explore pages distinguish empty catalogues and keep mobile filters usable', async () => {
  await withPage(
    async (page) => {
      page.setDefaultTimeout(8000)
      for (const [path, heading] of [
        ['policy-news', 'No policy updates yet'],
        ['opportunities', 'No opportunities published yet'],
      ]) {
        await page.goto(hub.origin + '/' + path)
        await page.getByRole('heading', { name: heading }).waitFor()
        assert.ok(await page.locator('.emptyCta a').isVisible())
      }
      await page.goto(hub.origin + '/coys')
      await page.locator('.exploreMore').click()
      assert.equal(await page.locator('.coyCard').count(), 24)
      await page.getByRole('button', { name: 'Type (All)' }).click()
      await page.locator('#listing-types .pill').nth(1).click()
      assert.ok((await page.locator('.coyCard').count()) <= 12)
      await page.locator('.extraFilters summary').click()
      assert.ok(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      )
      await page.getByRole('button', { name: 'Clear filters' }).click()
      assert.equal(await page.locator('.coyCard').count(), 12)
    },
    'operator',
    { width: 320, height: 700 },
  )
})

test('resource recheck queue exposes review controls to a publisher', async () => {
  await withPage(async (page) => {
    page.setDefaultTimeout(8000)
    await page.goto(hub.origin + '/resources/issues')
    await page.getByRole('button', { name: 'Review resource' }).first().click()
    const panel = page.locator('form.resourceReview')
    await panel.getByLabel('Responsible team').selectOption('finance')
    await panel.getByLabel('Recheck after').selectOption('30')
    await panel.getByRole('button', { name: 'Cancel', exact: true }).click()
    await page
      .getByRole('combobox', { name: 'Queue', exact: true })
      .selectOption('due')
    await page
      .getByRole('combobox', { name: 'Review team', exact: true })
      .selectOption('finance')
    await page.getByText('Queue clear', { exact: true }).waitFor()
  }, 'operator')
})
