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
const withPage = (run) => withHubPage(hub, browser, run, 'pending')
const course = (prompt = 'Synthetic course question') => ({
  version: 'synthetic-course-v1',
  revision: 'synthetic-course-revision',
  passScore: 1,
  modules: [
    {
      title: 'Synthetic course module',
      minutes: 1,
      body: ['Synthetic module text'],
    },
  ],
  quiz: [
    {
      id: 'synthetic-question',
      prompt,
      choices: [
        { id: 'a', text: 'Synthetic first answer' },
        { id: 'b', text: 'Synthetic second answer' },
      ],
    },
  ],
  alreadyPassed: false,
})
const respond = (route, body, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })
const startQuiz = async (page) => {
  await page.goto(`${hub.origin}/onboarding/course`)
  await page
    .getByRole('button', { name: 'Start the membership test', exact: true })
    .click()
  await page
    .getByRole('radio', { name: 'Synthetic first answer', exact: true })
    .focus()
  await page.keyboard.press('Space')
}

test('course recovery preserves answers only while the full course content matches', async () => {
  await withPage(async (page) => {
    let reads = 0,
      release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    await page.route('**/api/member/course', async (route) => {
      const read = ++reads
      if (read === 2) await gate
      await respond(
        route,
        read === 2
          ? { error: { message: 'Synthetic course outage' } }
          : course(read >= 4 ? 'Changed synthetic question' : undefined),
        read === 2 ? 503 : 200,
      )
    })
    try {
      await startQuiz(page)
      await page
        .getByRole('button', { name: 'Refresh course', exact: true })
        .click()
      await page
        .getByText('Loading membership course…', { exact: true })
        .waitFor()
      assert.equal(await page.getByRole('radio').count(), 0)
      assert.equal(
        await page
          .getByRole('button', { name: 'Submit and continue', exact: true })
          .count(),
        0,
      )
      release()
      await page.getByText('Synthetic course outage', { exact: true }).waitFor()
      await page.getByRole('button', { name: 'Retry', exact: true }).focus()
      await page.keyboard.press('Enter')
      const answer = page.getByRole('radio', {
        name: 'Synthetic first answer',
        exact: true,
      })
      await answer.waitFor()
      assert.equal(await answer.isChecked(), true)
      await page
        .getByRole('button', { name: 'Refresh course', exact: true })
        .click()
      await page
        .getByText(
          'Course content changed. Your previous answers have been cleared.',
          { exact: true },
        )
        .waitFor()
      await page
        .getByRole('button', { name: 'Start the membership test', exact: true })
        .click()
      await page
        .getByRole('heading', {
          name: '1. Changed synthetic question',
          exact: true,
        })
        .waitFor()
      assert.equal(await answer.isChecked(), false)
    } finally {
      release()
    }
  })
})

test('malformed course reads show retry and preserve answers through valid recovery', async () => {
  await withPage(async (page) => {
    let reads = 0
    await page.route('**/api/member/course', (route) => {
      reads += 1
      return respond(
        route,
        reads === 2 ? { ...course(), quiz: null } : course(),
      )
    })
    await startQuiz(page)
    await page
      .getByRole('button', { name: 'Refresh course', exact: true })
      .click()
    await page
      .getByText('Could not load complete course content. Please retry.', {
        exact: true,
      })
      .waitFor()
    assert.equal(await page.getByRole('radio').count(), 0)
    assert.equal(
      await page
        .getByRole('button', { name: 'Submit and continue', exact: true })
        .count(),
      0,
    )
    await page.getByRole('button', { name: 'Retry', exact: true }).focus()
    await page.keyboard.press('Enter')
    const answer = page.getByRole('radio', {
      name: 'Synthetic first answer',
      exact: true,
    })
    await answer.waitFor()
    assert.equal(await answer.isChecked(), true)
    assert.equal(reads, 3)
  })
})

test('stale quiz submission reloads the course and clears answers when its revision changes', async () => {
  await withPage(async (page) => {
    let reads = 0
    await page.route('**/api/member/course', (route) =>
      respond(route, {
        ...course(),
        revision: ++reads === 1 ? 'original-revision' : 'updated-revision',
      }),
    )
    await page.route('**/api/member/course/submit', (route) => {
      assert.equal(route.request().postDataJSON().revision, 'original-revision')
      return respond(
        route,
        {
          error: {
            code: 'course_changed',
            message:
              'Course content changed. Refresh the course and try again.',
          },
        },
        409,
      )
    })
    await startQuiz(page)
    await page
      .getByRole('button', { name: 'Submit and continue', exact: true })
      .click()
    await page
      .getByText(
        'Course content changed. Your previous answers have been cleared.',
        { exact: true },
      )
      .waitFor()
    await page
      .getByRole('button', { name: 'Start the membership test', exact: true })
      .click()
    assert.equal(
      await page
        .getByRole('radio', { name: 'Synthetic first answer', exact: true })
        .isChecked(),
      false,
    )
    assert.equal(reads, 2)
  })
})

test('failed quiz submission retains answers and blocks duplicate actions', async () => {
  await withPage(async (page) => {
    let submissions = 0,
      release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    await page.route('**/api/member/course', (route) =>
      respond(route, course()),
    )
    await page.route('**/api/member/course/submit', async (route) => {
      submissions += 1
      const accountId = await page.evaluate(
        () => JSON.parse(localStorage.getItem('youngo-hub:session-account')).id,
      )
      assert.deepEqual(route.request().postDataJSON(), {
        answers: { 'synthetic-question': 'a' },
        revision: 'synthetic-course-revision',
        accountId,
      })
      await gate
      await respond(
        route,
        {
          error: {
            code: 'quiz_failed',
            message: 'Synthetic quiz score below pass score',
          },
        },
        400,
      )
    })
    try {
      await startQuiz(page)
      await page
        .getByRole('button', { name: 'Submit and continue', exact: true })
        .click()
      await page
        .getByRole('button', { name: 'Checking…', exact: true })
        .waitFor()
      for (const name of ['Refresh course', 'Back to modules', 'Checking…'])
        assert.equal(
          await page.getByRole('button', { name, exact: true }).isDisabled(),
          true,
        )
      assert.equal(await page.getByRole('radio').first().isDisabled(), true)
      release()
      await page
        .getByRole('alert')
        .getByText('Synthetic quiz score below pass score', { exact: true })
        .waitFor()
      assert.equal(
        await page
          .getByRole('radio', { name: 'Synthetic first answer', exact: true })
          .isChecked(),
        true,
      )
      assert.equal(
        await page.getByRole('button', { name: 'Retry', exact: true }).count(),
        0,
      )
      assert.equal(
        await page
          .getByRole('button', { name: 'Submit and continue', exact: true })
          .isEnabled(),
        true,
      )
      assert.equal(submissions, 1)
    } finally {
      release()
    }
  })
})

test('course ignores successful submissions after leaving the page', async () => {
  await withPage(async (page) => {
    let release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    await page.route('**/api/member/course', (route) =>
      respond(route, course()),
    )
    await page.route('**/api/member/course/submit', async (route) => {
      await gate
      const account = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('youngo-hub:session-account')),
      )
      await respond(route, {
        passed: true,
        score: 1,
        total: 1,
        account: { ...account, isVerified: true },
      })
    })
    try {
      await startQuiz(page)
      await page
        .getByRole('button', { name: 'Submit and continue', exact: true })
        .click()
      await page
        .getByRole('button', { name: 'Checking…', exact: true })
        .waitFor()
      await page.evaluate(() => {
        history.pushState({}, '', '/onboarding')
        dispatchEvent(new PopStateEvent('popstate'))
      })
      await page
        .getByRole('heading', { name: 'Membership course', exact: true })
        .waitFor({ state: 'detached' })
      const completed = page.waitForResponse((response) =>
        response.url().endsWith('/member/course/submit'),
      )
      release()
      await completed
      // Flush promise continuations and the next render before checking the profile hint.
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      )
      assert.equal(
        await page.evaluate(() =>
          Boolean(
            JSON.parse(localStorage.getItem('youngo-hub:session-account'))
              .isVerified,
          ),
        ),
        false,
      )
      assert.equal(
        await page
          .getByRole('heading', { name: 'You’re verified', exact: true })
          .count(),
        0,
      )
    } finally {
      release()
    }
  })
})

test('course drops answers and ignores a delayed result after a real cross-tab account switch', async () => {
  await withPage(async (page, context) => {
    let release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    await page.route('**/api/member/course', (route) =>
      respond(route, course()),
    )
    await page.route('**/api/member/course/submit', async (route) => {
      const account = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('youngo-hub:session-account')),
      )
      await gate
      await respond(route, {
        passed: true,
        score: 1,
        total: 1,
        account: { ...account, isVerified: true },
      })
    })
    try {
      await startQuiz(page)
      await page
        .getByRole('button', { name: 'Submit and continue', exact: true })
        .click()
      await page
        .getByRole('button', { name: 'Checking…', exact: true })
        .waitFor()
      const login = await context.request.post(`${hub.origin}/api/auth/login`, {
        data: {
          email: hub.personas.member.email,
          password: hub.personas.member.password,
        },
      })
      assert.equal(login.status(), 200)
      const other = await context.newPage()
      await other.goto(`${hub.origin}/onboarding`)
      await other
        .getByRole('heading', { name: 'Status: Verified member', exact: true })
        .waitFor()
      await page
        .getByRole('heading', { name: 'Synthetic course module', exact: true })
        .waitFor()
      assert.equal(
        await page.evaluate(
          () =>
            JSON.parse(localStorage.getItem('youngo-hub:session-account')).id,
        ),
        hub.personas.member.id,
      )
      const completed = page.waitForResponse((response) =>
        response.url().endsWith('/member/course/submit'),
      )
      release()
      await completed
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      )
      assert.equal(
        await page.evaluate(
          () =>
            JSON.parse(localStorage.getItem('youngo-hub:session-account')).id,
        ),
        hub.personas.member.id,
      )
      assert.equal(
        await page
          .getByRole('heading', { name: 'You’re verified', exact: true })
          .count(),
        0,
      )
      await page
        .getByRole('button', { name: 'Start the membership test', exact: true })
        .click()
      assert.equal(
        await page
          .getByRole('radio', { name: 'Synthetic first answer', exact: true })
          .isChecked(),
        false,
      )
    } finally {
      release()
    }
  })
})

test('course submits its account binding and preserves answers after a session mismatch', async () => {
  await withPage(async (page) => {
    await page.route('**/api/member/course', (route) =>
      respond(route, course()),
    )
    await page.route('**/api/member/course/submit', async (route) => {
      const accountId = await page.evaluate(
        () => JSON.parse(localStorage.getItem('youngo-hub:session-account')).id,
      )
      assert.equal(route.request().postDataJSON().accountId, accountId)
      await respond(
        route,
        {
          error: {
            code: 'course_account_changed',
            message:
              'Your signed-in account changed. Reload the page before submitting again.',
          },
        },
        409,
      )
    })
    await startQuiz(page)
    await page
      .getByRole('button', { name: 'Submit and continue', exact: true })
      .click()
    await page
      .getByRole('alert')
      .getByText(
        'Your signed-in account changed. Reload the page before submitting again.',
        { exact: true },
      )
      .waitFor()
    assert.equal(
      await page
        .getByRole('radio', { name: 'Synthetic first answer', exact: true })
        .isChecked(),
      true,
    )
    assert.equal(
      await page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('youngo-hub:session-account'))
            .isVerified,
      ),
      false,
    )
  })
})

test('course rejects a passing response for another account', async () => {
  await withPage(async (page) => {
    await page.route('**/api/member/course', (route) =>
      respond(route, course()),
    )
    await page.route('**/api/member/course/submit', (route) =>
      respond(route, {
        passed: true,
        score: 1,
        total: 1,
        account: { id: 'synthetic-other-account', isVerified: true },
      }),
    )
    await startQuiz(page)
    await page
      .getByRole('button', { name: 'Submit and continue', exact: true })
      .click()
    await page
      .getByRole('alert')
      .getByText(
        'Could not confirm this course result. Refresh the course and try again.',
        { exact: true },
      )
      .waitFor()
    assert.equal(
      await page
        .getByRole('radio', { name: 'Synthetic first answer', exact: true })
        .isChecked(),
      true,
    )
    assert.equal(
      await page.evaluate(() =>
        Boolean(
          JSON.parse(localStorage.getItem('youngo-hub:session-account'))
            .isVerified,
        ),
      ),
      false,
    )
  })
})

test('course preserves answers and account state when passing confirmations are inconsistent', async () => {
  await withPage(async (page) => {
    let submission = 0
    const patches = [
      { accountVerified: false },
      { score: 0 },
      { total: 2 },
      { passed: 'true' },
      { score: 1.5 },
    ]
    await page.route('**/api/member/course', (route) =>
      respond(route, course()),
    )
    await page.route('**/api/member/course/submit', async (route) => {
      const account = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('youngo-hub:session-account')),
      )
      const { accountVerified = true, ...patch } = patches[submission++]
      await respond(route, {
        passed: true,
        score: 1,
        total: 1,
        account: { ...account, isVerified: accountVerified },
        ...patch,
      })
    })
    await startQuiz(page)
    for (let index = 0; index < patches.length; index += 1) {
      await page
        .getByRole('button', { name: 'Submit and continue', exact: true })
        .click()
      await page
        .getByRole('alert')
        .getByText(
          'Could not confirm this course result. Refresh the course and try again.',
          { exact: true },
        )
        .waitFor()
      assert.equal(submission, index + 1)
      assert.equal(
        await page
          .getByRole('radio', { name: 'Synthetic first answer', exact: true })
          .isChecked(),
        true,
      )
      assert.equal(
        await page.evaluate(
          () =>
            JSON.parse(localStorage.getItem('youngo-hub:session-account'))
              .isVerified,
        ),
        false,
      )
      assert.equal(
        await page
          .getByRole('heading', { name: 'You’re verified', exact: true })
          .count(),
        0,
      )
    }
  })
})

test('course accepts a current passing response for the submitting account', async () => {
  await withPage(async (page) => {
    await page.route('**/api/member/course', (route) =>
      respond(route, course()),
    )
    await page.route('**/api/member/course/submit', async (route) => {
      const account = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('youngo-hub:session-account')),
      )
      await respond(route, {
        passed: true,
        score: 1,
        total: 1,
        account: { ...account, isVerified: true },
      })
    })
    await startQuiz(page)
    await page
      .getByRole('button', { name: 'Submit and continue', exact: true })
      .click()
    await page
      .getByRole('heading', { name: 'You’re verified', exact: true })
      .waitFor()
    assert.equal(
      await page
        .getByRole('button', { name: 'Enter platform', exact: true })
        .isEnabled(),
      true,
    )
    assert.equal(await page.getByRole('radio').count(), 0)
  })
})
