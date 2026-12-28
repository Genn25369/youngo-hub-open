import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  WORKING_GROUP_SLUGS,
  workingGroupLabel,
  workingGroupTopic,
} from '../shared/workingGroups.js'
import { GCT_DESKS } from '../shared/representation.js'
import { validateEditableContent } from '../shared/contentValidation.js'
import { announcementView } from '../shared/announcementEngagement.js'
import { getGroup, setPublishedContent } from '../server/lib/store.js'
import { groupView } from '../server/lib/publicViews.js'

const fixtures = JSON.parse(
  readFileSync(new URL('../data/fixtures.json', import.meta.url), 'utf8'),
)
const cwp = fixtures.groups.find((group) => group.slug === 'cwp')

test('CWP is a registered working group with a topic and no slug clash', () => {
  assert.ok(WORKING_GROUP_SLUGS.has('cwp'))
  assert.equal(workingGroupLabel('cwp'), 'Chemicals, Waste & Pollution (CWP)')
  assert.equal(workingGroupTopic('cwp')?.key, 'nature-food')
  assert.equal(
    GCT_DESKS.some((desk) => desk.slug === 'cwp'),
    false,
  )
})

test('CWP fixture carries its logo, membership form, and no invented contacts', () => {
  assert.ok(cwp)
  assert.equal(cwp.logo, '/wg/cwp/logo-512.webp')
  assert.equal(cwp.join.url, 'https://forms.gle/Example0000000012')
  assert.equal(cwp.join.prerequisite.href, '/join')
  assert.equal(
    fixtures.directory.some((entry) => entry.wg === 'cwp'),
    false,
  )
})

test('the public group view keeps the logo and join steps', () => {
  const view = groupView({ ...cwp, publicSpace: false })
  assert.equal(view.logo, cwp.logo)
  assert.equal(view.join.label, 'CWP Membership Form')
  assert.equal(
    groupView(cwp, { includePrivate: true }).workspaceResourcesLocked,
    false,
  )
  assert.equal(view.focusLine, undefined)
})

test('announcements may be tagged with an existing working group', () => {
  const payload = {
    slug: 'cwp-launch',
    title: 'New working group: Chemicals, Waste & Pollution (CWP)',
    body: 'We are pleased to announce the YOUNGO CWP Working Group.',
    ctaUrl: 'https://forms.gle/Example0000000012',
    ctaLabel: 'CWP Membership Form',
    wg: 'cwp',
  }
  const ok = validateEditableContent('announcement', payload, {
    groupSlugs: ['cwp'],
  })
  assert.equal(ok.ok, true)
  assert.equal(ok.value.wg, 'cwp')
  assert.equal(announcementView(ok.value).wg, 'cwp')

  const bad = validateEditableContent(
    'announcement',
    { ...payload, wg: 'not-a-group' },
    { groupSlugs: ['cwp'] },
  )
  assert.equal(bad.ok, false)
  assert.ok(bad.errors.wg)

  const plain = validateEditableContent(
    'announcement',
    { ...payload, wg: '' },
    { groupSlugs: ['cwp'] },
  )
  assert.equal(plain.ok, true)
  assert.equal('wg' in plain.value, false)
})

test('a group page lists the announcements tagged with it', () => {
  setPublishedContent([
    {
      contentType: 'announcement',
      contentKey: 'cwp-launch',
      publishedAt: '2026-12-01T09:00:00.000Z',
      payload: {
        title: 'New working group: CWP',
        body: 'We are pleased to announce the YOUNGO CWP Working Group.',
        wg: 'cwp',
      },
    },
    {
      contentType: 'announcement',
      contentKey: 'other',
      publishedAt: '2026-12-01T10:00:00.000Z',
      payload: { title: 'Other', body: 'Not about CWP at all here.' },
    },
  ])
  try {
    const group = getGroup('cwp')
    assert.deepEqual(
      group.announcements.map((item) => item.slug),
      ['cwp-launch'],
    )
    assert.equal(getGroup('water').announcements.length, 0)
  } finally {
    setPublishedContent([])
  }
})
