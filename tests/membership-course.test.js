import assert from 'node:assert/strict'
import test from 'node:test'
import {
  isMembershipCourse,
  isMembershipCourseResult,
} from '../src/lib/membershipCourse.js'
import {
  COURSE_MODULES,
  COURSE_REVISION,
  COURSE_VERSION,
  PASS_SCORE,
  QUIZ,
} from '../server/lib/membershipCourse.js'

const course = () => ({
  version: COURSE_VERSION,
  revision: COURSE_REVISION,
  passScore: PASS_SCORE,
  modules: structuredClone(COURSE_MODULES),
  quiz: QUIZ.map(({ id, prompt, choices }) => ({
    id,
    prompt,
    choices: structuredClone(choices),
  })),
})

test('membership course accepts the server public read contract', () => {
  assert.equal(isMembershipCourse(course()), true)
})

test('membership course rejects incomplete and ambiguous reads without throwing', () => {
  const invalid = [
    null,
    {},
    [],
    'course',
    ...[
      { revision: '' },
      { version: null },
      { modules: [] },
      { modules: [null] },
      { modules: [{ title: 'Module', minutes: 1, body: null }] },
      { quiz: null },
      { quiz: [null] },
      { passScore: 0 },
      { passScore: QUIZ.length + 1 },
      { passScore: 1.5 },
    ].map((patch) => ({ ...course(), ...patch })),
  ]
  const duplicateQuestion = course()
  duplicateQuestion.quiz.push(structuredClone(duplicateQuestion.quiz[0]))
  const duplicateChoice = course()
  duplicateChoice.quiz[0].choices.push(
    structuredClone(duplicateChoice.quiz[0].choices[0]),
  )
  const missingChoice = course()
  missingChoice.quiz[0].choices = [null]
  invalid.push(duplicateQuestion, duplicateChoice, missingChoice)
  for (const value of invalid) assert.equal(isMembershipCourse(value), false)
})

test('course confirmation requires verification and a consistent passing score for the submitting account', () => {
  const passing = {
    passed: true,
    score: PASS_SCORE,
    total: QUIZ.length,
    account: { id: 'synthetic-member', isVerified: true },
  }
  const valid = (result) =>
    isMembershipCourseResult(result, course(), 'synthetic-member')
  assert.equal(valid(passing), true)
  assert.equal(valid({ ...passing, score: QUIZ.length }), true)
  for (const result of [
    null,
    {},
    ...[
      { passed: 'true' },
      { passed: false },
      { account: null },
      { account: { id: 'other-member', isVerified: true } },
      { account: { id: 'synthetic-member', isVerified: false } },
      { account: { id: 'synthetic-member' } },
      { score: PASS_SCORE - 1 },
      { score: QUIZ.length + 1 },
      { score: PASS_SCORE + 0.5 },
      { score: String(PASS_SCORE) },
      { total: QUIZ.length + 1 },
      { total: String(QUIZ.length) },
    ].map((patch) => ({ ...passing, ...patch })),
  ])
    assert.equal(valid(result), false)
  assert.equal(isMembershipCourseResult(passing, course(), null), false)
})
