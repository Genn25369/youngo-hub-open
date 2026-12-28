import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  WORKING_GROUP_SLUGS,
  workingGroupLabel,
  workingGroupTopic,
} from '../shared/workingGroups.js'
import { GCT_DESKS } from '../shared/representation.js'
import { getGroup } from '../server/lib/store.js'
import { groupView } from '../server/lib/publicViews.js'
import { getWgOnboarding } from '../src/content/wgOnboarding.js'

const fixtures = JSON.parse(
  readFileSync(new URL('../data/fixtures.json', import.meta.url), 'utf8'),
)
const mg = fixtures.groups.find((group) => group.slug === 'mgwg')
const directory = fixtures.directory.find((entry) => entry.wg === 'mgwg')

test('MGWG is a registered working group with a topic and no slug clash', () => {
  assert.ok(WORKING_GROUP_SLUGS.has('mgwg'))
  assert.equal(
    workingGroupLabel('mgwg'),
    'YOUNGO Mountains and Glaciers Working Group (MGWG)',
  )
  assert.equal(workingGroupTopic('mgwg')?.key, 'nature-food')
  assert.equal(
    GCT_DESKS.some((desk) => desk.slug === 'mgwg'),
    false,
  )
})

test('the fixture carries the official description, membership form, inbox, and WhatsApp, with no invented contacts', () => {
  assert.ok(mg)
  assert.equal(mg.monogram, 'MGWG')
  assert.equal(
    mg.focusLine,
    'Brings mountain and glacier issues into international climate discussions and channels youth and mountain-community perspectives into YOUNGO processes, including the GYS and SB Position Papers.',
  )
  assert.equal(mg.join.url, 'https://forms.gle/Example0000000013')
  assert.equal(mg.join.label, 'MGWG Membership Form')
  assert.equal(mg.join.prerequisite.href, '/join')
  assert.equal(
    mg.whatsappUrl,
    'https://chat.whatsapp.com/Example000000000000007?s=cl&p=a&iam=2',
  )
  assert.equal(mg.logo, undefined)
  assert.ok(directory)
  assert.equal(directory.publicEmail, 'contact-73@example.org')
  assert.equal(directory.personName, undefined)
  assert.doesNotMatch(directory.description, /Atal/i)
})

test('the public group view keeps the join steps and hides the WhatsApp invite', () => {
  const view = groupView({ ...mg, publicSpace: false })
  assert.equal(view.join.label, 'MGWG Membership Form')
  assert.equal(view.whatsappUrl, undefined)
  assert.equal(view.focusLine, undefined)
  assert.equal(groupView(mg, { includePrivate: true }).whatsappUrl, undefined)
  assert.equal(
    groupView(mg, { includePrivate: true, includeWorkspace: true }).whatsappUrl,
    mg.whatsappUrl,
  )
})

test('the group page exposes the working-group inbox once loaded from the store', () => {
  const group = getGroup('mgwg')
  assert.ok(group)
  assert.equal(group.contact?.publicEmail, 'contact-73@example.org')
  assert.equal(group.contact?.personName, undefined)
  assert.equal(group.contact?.roleTitle, 'Mountains and Glaciers WG (MGWG)')
})

test('onboarding uses the official Council decision and does not name a lead', () => {
  const onboard = getWgOnboarding('mgwg')
  const text = onboard.presentation.join(' ')
  assert.match(text, /August 2026/)
  assert.match(text, /YOUNGO Council/)
  assert.match(text, /MGWG Membership Form/)
  assert.match(text, /contact-73@example.org/)
  assert.match(text, /WhatsApp/)
  assert.doesNotMatch(text, /Atal/i)
})
