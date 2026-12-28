import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { unfcccListCheck } from '../server/lib/unfcccAdmitted.js'
import {
  findAdmitted,
  indexOf,
  websiteHost,
} from '../server/lib/unfcccMatch.js'

const organisations = [
  {
    name: 'Centre for Environmental Justice (CEJ)',
    website: 'http://www.ejustice.example',
    country: 'Sri Lanka',
    constituency: 'Environmental',
  },
  {
    name: 'Université de Synthèse (USY)',
    website: 'https://usy.example/',
    country: 'Switzerland',
    constituency: 'Research and independent',
  },
  {
    name: 'Green Youth Network Kenya',
    website: 'https://facebook.com/gynk',
    country: 'Kenya',
    constituency: 'Youth',
  },
  { name: 'CARE', website: '', country: '', constituency: 'NONE' },
]

function listFile(t, content, name = 'list.json') {
  const folder = mkdtempSync(path.join(tmpdir(), 'unfccc-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const file = path.join(folder, name)
  writeFileSync(
    file,
    typeof content === 'string' ? content : JSON.stringify(content),
  )
  return file
}
const NOW = Date.parse('2026-12-25T12:00:00Z')
const list = (fields = {}) => ({
  downloadedAt: '2026-12-25T02:00:00Z',
  sourceUpdatedAt: '2026-12-24T18:01:48.31',
  organisations,
  ...fields,
})
const check = (file, organisation) =>
  unfcccListCheck(organisation, {
    env: { UNFCCC_ADMITTED_NGOS_FILE: file },
    now: NOW,
  })

test('names match across accents, languages, case and bracketed acronyms', () => {
  const index = indexOf(organisations)
  const find = (name, website) => findAdmitted({ name, website }, index)
  for (const name of [
    'CENTRE FOR ENVIRONMENTAL JUSTICE',
    'CEJ (Center for Environmental Justice)',
  ])
    assert.equal(find(name).org.country, 'Sri Lanka', name)
  assert.equal(find('University of Synthese').result, 'match')
  assert.equal(find('Another name', 'usy.example/about').by, 'website')
  assert.equal(find('Green Youth Network Uganda').result, 'possible')
  // One shared word or a shared social network proves nothing.
  assert.equal(find('Care').result, 'none')
  assert.equal(find('Other', 'https://facebook.com/other').result, 'none')
  assert.equal(websiteHost('@handle'), '')
})

test('each claim and result gives the team a different verdict', (t) => {
  const file = listFile(t, list())
  const verdict = (name, claimsAdmission) =>
    check(file, { name, claimsAdmission }).verdict
  assert.equal(verdict('Unknown Company Ltd', true), 'claim_not_found')
  assert.equal(verdict('Unknown Company Ltd', false), 'not_listed')
  assert.equal(verdict('Green Youth Network Uganda', true), 'claim_similar')
  assert.equal(
    verdict('Green Youth Network Uganda', false),
    'similar_not_claimed',
  )
  assert.equal(
    verdict('Centre for Environmental Justice', true),
    'claim_supported',
  )
  assert.equal(
    verdict('Centre for Environmental Justice', false),
    'listed_not_claimed',
  )
})

test('no list, a broken list or an old one never stops a review', (t) => {
  const organisation = { name: 'Green Youth Network Kenya' }
  assert.equal(unfcccListCheck(organisation, { env: {} }), null)
  assert.equal(check('/nowhere/list.json', organisation), null)
  assert.equal(check(listFile(t, '{"organisations":'), organisation), null)
  assert.equal(
    check(listFile(t, list({ organisations: [] })), organisation),
    null,
  )
  const fresh = listFile(t, list())
  assert.equal(check(fresh, organisation).listIsOld, false)
  // A later broken download keeps the last good list in use.
  writeFileSync(fresh, '{')
  utimesSync(fresh, new Date(), new Date(Date.now() + 5000))
  assert.equal(check(fresh, organisation).verdict, 'listed_not_claimed')
  for (const downloadedAt of ['2026-11-01T00:00:00Z', undefined])
    assert.equal(
      check(listFile(t, list({ downloadedAt })), organisation).listIsOld,
      true,
    )
})
