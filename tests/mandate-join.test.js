import assert from 'node:assert/strict'
import test from 'node:test'
import {
  cleanMandateNote,
  cohortBySlug,
  linksInNote,
  MANDATE_COHORTS,
  mandateJoinPath,
  mandateSlugFromPath,
} from '../shared/mandateJoin.js'

test('each mandate registration link has its own checklist', () => {
  const slugs = MANDATE_COHORTS.map((item) => item.slug)
  assert.deepEqual(slugs, ['gct', 'contact-points', 'comms', 'policy', 'coy'])
  for (const cohort of MANDATE_COHORTS) {
    assert.equal(cohortBySlug(cohort.slug).label, cohort.label)
    assert.deepEqual(
      cohort.tasks.slice(0, 3).map((task) => task.id),
      ['mandate', 'role', 'activities'],
    )
    assert.equal(mandateJoinPath(cohort.slug), `/join/mandate/${cohort.slug}`)
  }
})

test('a mandate path resolves only the cohort slug', () => {
  assert.equal(mandateSlugFromPath('/join/mandate/policy'), 'policy')
  assert.equal(
    mandateSlugFromPath('/join/mandate/contact-points/'),
    'contact-points',
  )
  assert.equal(mandateSlugFromPath('/join'), '')
  assert.equal(cohortBySlug('admin'), null)
})

test('notes keep https links and drop the rest', () => {
  const note = cleanMandateNote(
    '  Statement https://gys.youngohub.org/cop31.html.\n\nAlso http://example.com/doc), and javascript:alert(1)',
  )
  assert.deepEqual(linksInNote(note), [
    'https://gys.youngohub.org/cop31.html',
    'http://example.com/doc',
  ])
  assert.deepEqual(linksInNote('no link here'), [])
})

function visibleChecklistText() {
  const parts = []
  for (const cohort of MANDATE_COHORTS) {
    parts.push(cohort.label, cohort.intro)
    for (const task of cohort.tasks) {
      parts.push(task.title, task.detail, task.hrefLabel, task.noteLabel)
    }
  }
  return parts.filter(Boolean).join('\n')
}

test('checklist copy explains the role form in plain language', () => {
  const gct = cohortBySlug('gct')
  const roleStep = gct.tasks.find(
    (task) => task.id === 'role' && task.href === '/role',
  )
  assert.equal(roleStep.title, 'Tell us about your role')
  assert.equal(roleStep.hrefLabel, 'Open the role form')
  assert.match(
    roleStep.detail,
    /Tell us about your GCT role\. Pick your team, then paste a link that shows you were elected or appointed/,
  )
  assert.match(roleStep.detail, /public Representation page/)
  assert.match(gct.intro, /which team you work on/)
  const teamList =
    /Membership, Partnerships, Finance, Coordination Support, or Internal Management/
  assert.match(
    gct.tasks.find((task) => task.id === 'role' && !task.href).detail,
    teamList,
  )
  assert.match(
    gct.tasks.find((task) => task.id === 'desk-note').detail,
    teamList,
  )
  const gctText = [
    gct.intro,
    ...gct.tasks.flatMap((task) => [task.title, task.detail, task.noteLabel]),
  ]
    .filter(Boolean)
    .join('\n')
  assert.equal(gctText.includes('Selections'), false)
  assert.equal(
    /\\bCoordination\\b/.test(gctText.replaceAll('Coordination Support', '')),
    false,
  )

  const course = gct.tasks.find((task) => task.id === 'course')
  assert.equal(course.title, 'Complete the membership course')
  assert.equal(
    gct.tasks.find((task) => task.id === 'mandate').title,
    'Your appointment',
  )

  const text = visibleChecklistText()
  for (const phrase of [
    'File the role claim',
    'role claim',
    'evidence link',
    'Representation portal',
    'File a GCT',
    'File a Working Group',
    'File an Operational',
    'File the claim',
    'choose the desk',
    'Name the desk',
    'Set the body',
  ]) {
    assert.equal(
      text.toLowerCase().includes(phrase.toLowerCase()),
      false,
      phrase,
    )
  }

  for (const cohort of MANDATE_COHORTS) {
    const step = cohort.tasks.find((task) => task.href === '/role')
    assert.match(step.detail, /YOUNGO admin or a GCT member will check it/)
  }
})
