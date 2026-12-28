const text = (value) => typeof value === 'string' && value.trim().length > 0
const uniqueIds = (items) =>
  items.every((item) => text(item?.id)) &&
  new Set(items.map((item) => item.id)).size === items.length

// Validate the read contract before rendering or binding answers to its revision.
export function isMembershipCourse(value) {
  return Boolean(
    value &&
    text(value.version) &&
    text(value.revision) &&
    Array.isArray(value.modules) &&
    value.modules.length > 0 &&
    value.modules.every(
      (module) =>
        text(module?.title) &&
        Number.isFinite(module.minutes) &&
        module.minutes > 0 &&
        Array.isArray(module.body) &&
        module.body.length > 0 &&
        module.body.every(text),
    ) &&
    Array.isArray(value.quiz) &&
    value.quiz.length > 0 &&
    uniqueIds(value.quiz) &&
    value.quiz.every(
      (question) =>
        text(question.prompt) &&
        Array.isArray(question.choices) &&
        question.choices.length >= 2 &&
        uniqueIds(question.choices) &&
        question.choices.every((choice) => text(choice.text)),
    ) &&
    Number.isInteger(value.passScore) &&
    value.passScore > 0 &&
    value.passScore <= value.quiz.length,
  )
}

export function isMembershipCourseResult(value, course, accountId) {
  return Boolean(
    accountId &&
    value?.passed === true &&
    value.account?.id === accountId &&
    value.account.isVerified === true &&
    Number.isInteger(value.score) &&
    value.total === course.quiz.length &&
    value.score >= course.passScore &&
    value.score <= value.total,
  )
}
