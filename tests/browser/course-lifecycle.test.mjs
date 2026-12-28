import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { chromium } from 'playwright'
import { startTestHub } from '../../scripts/ci/runtime.mjs'
import { withHubPage } from './page.mjs'
import {
  COURSE_MODULES,
  PASS_SCORE,
  QUIZ,
} from '../../server/lib/membershipCourse.js'

let hub, browser
before(async () => {
  hub = await startTestHub()
  browser = await chromium.launch({ headless: true })
})
after(async () => {
  await browser?.close()
  await hub?.close()
})

test('mobile keyboard course completion persists through reload without activating membership', async () => {
  await withHubPage(
    hub,
    browser,
    async (page, context) => {
      await page.goto(`${hub.origin}/onboarding/course`)
      for (let index = 0; index < COURSE_MODULES.length; index += 1) {
        const title = page.getByRole('heading', {
          name: COURSE_MODULES[index].title,
          exact: true,
        })
        await title.waitFor()
        assert.equal(
          await title.evaluate((element) => element === document.activeElement),
          true,
        )
        if (index < COURSE_MODULES.length - 1) {
          await page
            .getByRole('button', { name: 'Next module', exact: true })
            .focus()
          await page.keyboard.press('Enter')
        }
      }
      await page
        .getByRole('button', { name: 'Start the membership test', exact: true })
        .focus()
      await page.keyboard.press('Enter')
      const firstQuestion = page.getByRole('heading', {
        name: `1. ${QUIZ[0].prompt}`,
        exact: true,
      })
      await firstQuestion.waitFor()
      assert.equal(
        await firstQuestion.evaluate(
          (element) => element === document.activeElement,
        ),
        true,
      )
      // Exercise the real failing grade before submitting a threshold passing score.
      await page
        .getByRole('button', { name: 'Submit and continue', exact: true })
        .click()
      await page
        .getByRole('alert')
        .getByText(
          `You scored 0/${QUIZ.length}. You need at least ${PASS_SCORE} correct to pass. Review the modules and try again.`,
          { exact: true },
        )
        .waitFor()
      for (const [index, question] of QUIZ.entries()) {
        const choice = question.choices.find((item) =>
          index < PASS_SCORE
            ? item.id === question.correct
            : item.id !== question.correct,
        )
        await page
          .getByRole('radiogroup', {
            name: `${index + 1}. ${question.prompt}`,
            exact: true,
          })
          .getByRole('radio', { name: choice.text, exact: true })
          .focus()
        await page.keyboard.press('Space')
      }
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        true,
      )
      await page
        .getByRole('button', { name: 'Submit and continue', exact: true })
        .focus()
      await page.keyboard.press('Enter')
      const success = page.getByRole('heading', {
        name: 'You’re verified',
        exact: true,
      })
      await success.waitFor()
      assert.equal(
        await success.evaluate((element) => element === document.activeElement),
        true,
      )
      await page
        .getByRole('button', { name: 'Enter platform', exact: true })
        .focus()
      await page.keyboard.press('Enter')
      await page.waitForURL(`${hub.origin}/`)
      await page.goto(`${hub.origin}/onboarding`)
      await page
        .getByRole('heading', { name: 'Status: Verified member', exact: true })
        .waitFor()
      const response = await context.request.get(`${hub.origin}/api/auth/me`)
      const { account } = await response.json()
      assert.equal(account.isVerified, true)
      assert.equal(account.courseScore, PASS_SCORE)
      assert.equal(account.membershipStatus, 'awaiting_onboarding')
      assert.equal(account.constituencyWorkStatus, 'pending_onboarding')
      await page
        .getByRole('link', { name: 'Review course', exact: true })
        .click()
      await page
        .getByRole('heading', { name: COURSE_MODULES[0].title, exact: true })
        .waitFor()
    },
    'pending',
    { width: 390, height: 844 },
  )
})
