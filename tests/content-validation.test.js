import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  isPublicAssetUrl,
  validateContent,
  validateEditableContent,
} from '../shared/contentValidation.js'
import { resolveCoyStatus } from '../shared/coyStatus.js'

const fixtureFile = new URL('../data/fixtures.json', import.meta.url)

test('the checked-in Hub content passes validation', async () => {
  const content = JSON.parse(await readFile(fixtureFile, 'utf8'))
  assert.deepEqual(validateContent(content), [])
})

test('COY21 delegate applications record a close timestamp', async () => {
  const content = JSON.parse(await readFile(fixtureFile, 'utf8'))
  const applyUrl =
    'https://docs.google.com/forms/d/e/Example0000000000000000000000000000000000000000000000036/viewform'
  const coy = content.coys.find((item) => item.slug === 'coy21')
  const opportunity = content.opportunities.find(
    (item) => item.slug === 'coy21-delegates-eoi-2026',
  )
  const announcement = content.announcements.find(
    (item) => item.slug === 'coy21-delegates-eoi-2026',
  )
  const afterClose = new Date('2026-09-16T13:00:00.000Z')

  assert.equal(coy.status, 'concluded')
  assert.equal(coy.edition, 21)
  assert.equal(coy.theme, 'Climate on Every Coast')
  assert.equal(coy.applicationsCloseAt, '2026-09-05T23:59:00.000Z')
  assert.equal(resolveCoyStatus(coy, afterClose), 'concluded')
  assert.equal(coy.startsOn, '2026-11-05')
  assert.equal(coy.endsOn, '2026-11-07')
  assert.equal(coy.datesTbc, false)
  assert.equal(coy.registerUrl, applyUrl)
  assert.equal(opportunity.kind, 'call')
  assert.equal(opportunity.format, 'in_person')
  assert.equal(opportunity.deadlineAt, '2026-09-05T23:59:00.000Z')
  assert.equal(opportunity.linkUrl, applyUrl)
  assert.equal(announcement.pinned, false)
  assert.equal(announcement.ctaUrl, applyUrl)
  assert.equal(announcement.ctaDeadlineAt, '2026-09-05T23:59:00.000Z')
})

test('content validation reports common editing mistakes', () => {
  const content = {
    groups: [{ slug: 'finance' }],
    events: [
      {
        slug: 'call',
        title: '',
        type: 'meeting',
        wg: 'missing',
        meetingUrl: 'zoom dot us',
      },
      { slug: 'call', title: 'Second call', type: 'wg_call' },
    ],
    submissions: [],
    council: [],
    coys: [],
    announcements: [],
    directory: [{ group: 'leaders', roleTitle: '', description: '' }],
  }

  const errors = validateContent(content)
  assert.ok(errors.some((error) => error.includes('duplicate slug')))
  assert.ok(errors.some((error) => error.includes('type "meeting"')))
  assert.ok(
    errors.some((error) => error.includes('does not match a group slug')),
  )
  assert.ok(
    errors.some((error) => error.includes('full http:// or https:// URL')),
  )
  assert.ok(errors.some((error) => error.includes('group "leaders"')))
})

test('events and announcements accept a Hub poster path or https image URL', () => {
  assert.equal(isPublicAssetUrl('/events/energy-wg-cop31-debrief.jpg'), true)
  assert.equal(isPublicAssetUrl('https://example.com/poster.jpg'), true)
  assert.equal(isPublicAssetUrl('http://example.com/poster.jpg'), false)
  assert.equal(isPublicAssetUrl('/../secret.jpg'), false)
  assert.equal(isPublicAssetUrl('//evil.example/x.jpg'), false)

  const event = validateEditableContent(
    'event',
    {
      slug: 'energy-wg-cop31-debrief',
      title: 'Back to the Future with COP31: Energy Negotiations Debrief',
      type: 'wg_call',
      startsAt: '2026-12-06T16:00:00.000Z',
      endsAt: '2026-12-06T17:30:00.000Z',
      wg: 'energy',
      meetingUrl: 'https://form.jotform.com/000000000000001',
      imageUrl: '/events/energy-wg-cop31-debrief.jpg',
      remindAllMembers: true,
      description:
        'A COP31 energy negotiations debrief for children and youth.',
    },
    { groupSlugs: ['energy'] },
  )
  assert.equal(event.ok, true)
  assert.equal(event.value.imageUrl, '/events/energy-wg-cop31-debrief.jpg')
  assert.equal(event.value.remindAllMembers, true)
  assert.equal(event.value.wg, 'energy')

  const bad = validateEditableContent(
    'event',
    {
      slug: 'energy-wg-cop31-debrief',
      title: 'Back to the Future with COP31: Energy Negotiations Debrief',
      type: 'wg_call',
      startsAt: '2026-12-06T16:00:00.000Z',
      endsAt: '2026-12-06T17:30:00.000Z',
      imageUrl: '../secret.jpg',
    },
    { groupSlugs: ['energy'] },
  )
  assert.equal(bad.ok, false)
  assert.ok(bad.errors.imageUrl)

  const announcement = validateEditableContent(
    'announcement',
    {
      slug: 'energy-wg-cop31-debrief',
      title: 'Back to the Future with COP31: Energy Negotiations Debrief',
      body: 'Join the Energy Working Group for a COP31 energy negotiations debrief.',
      pinned: false,
      wg: 'energy',
      imageUrl: '/events/energy-wg-cop31-debrief.jpg',
      ctaUrl: 'https://form.jotform.com/000000000000001',
      ctaLabel: 'Register to join',
    },
    { groupSlugs: ['energy'] },
  )
  assert.equal(announcement.ok, true)
  assert.equal(
    announcement.value.imageUrl,
    '/events/energy-wg-cop31-debrief.jpg',
  )
  assert.equal(announcement.value.pinned, false)
  assert.equal(announcement.value.wg, 'energy')
})
