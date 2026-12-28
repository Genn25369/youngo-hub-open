import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import {
  POLICY_LIBRARY,
  policiesForGroup,
  policyLibraryPayload,
} from '../server/lib/policyLibrary.js'
import { WORKING_GROUPS } from '../shared/workingGroups.js'
import { OFFICIAL_POLICIES } from '../src/content/policies.js'
import {
  formatPolicyDate,
  policyDateLine,
  policyFlag,
  policyHref,
  policyStatus,
  policyTitle,
  readPolicyLanguage,
  searchPolicies,
} from '../src/lib/policies.js'

const ids = (items) => items.map((item) => item.id)
const find = (id) => POLICY_LIBRARY.find((policy) => policy.id === id)
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('library lists every document in the existing Drive catalogue', () => {
  assert.equal(POLICY_LIBRARY.length, 27)
  const driveIds = (href) => href.split('/d/')[1].split('/')[0]
  assert.deepEqual(
    new Set(POLICY_LIBRARY.map((p) => driveIds(p.href))),
    new Set(OFFICIAL_POLICIES.map((p) => p.id)),
  )
  for (const p of POLICY_LIBRARY) {
    assert.ok(p.summary && p.summary.length > 20, p.id)
    assert.ok(p.status, p.id)
    assert.ok(p.categoryLabel && p.typeLabel, p.id)
  }
})

test('translations cover the subfolder and the sets linked from document headers', () => {
  const translated = POLICY_LIBRARY.filter((p) => p.languages.length > 1)
  assert.equal(translated.length, 17)
  const links = translated.flatMap((p) => p.languages.map((l) => l.href))
  assert.equal(new Set(links).size, links.length)
  for (const p of translated) {
    assert.deepEqual(
      p.languages.map((l) => l.code),
      ['EN', 'AR', 'ZH', 'FR', 'PT', 'RU', 'ES'],
      p.id,
    )
  }
  const membership = POLICY_LIBRARY.find((p) => p.id === 'membership')
  assert.equal(
    membership.languages.find((l) => l.code === 'FR').href,
    'https://docs.google.com/document/d/1Example000000000000000000000000000000000095/view',
  )
  const principles = POLICY_LIBRARY.find((p) => p.id === 'principles')
  assert.deepEqual(
    principles.languages.map((l) => l.code),
    ['EN'],
  )
})

test('no document is under reform since the FP Mandate and EPG were adopted', () => {
  assert.deepEqual(ids(POLICY_LIBRARY.filter((p) => p.underReform)), [])
})

test('the FP Mandate and Election Process Guidelines show the text adopted in December 2026', () => {
  for (const [id, driveId, tab] of [
    [
      'focal-point-mandate',
      'Example0000000000000000000000000000000000047',
      't.nms8evdrxxnb',
    ],
    [
      'election-process-guidelines',
      'Example0000000000000000000000000000000000048',
      't.3ub0hrjt4jr2',
    ],
  ]) {
    const policy = POLICY_LIBRARY.find((p) => p.id === id)
    const href = `https://docs.google.com/document/d/${driveId}/view?tab=${tab}`
    assert.equal(policy.href, href)
    assert.equal(policyHref(policy), href)
    assert.equal(OFFICIAL_POLICIES.find((p) => p.id === driveId).href, href)
    assert.equal(policyFlag(policy, Date.parse('2026-12-25')), '')
    assert.equal(policyDateLine(policy), 'Issue 2, Dec 2026')
    assert.match(policy.documentNote, /adopted on 24 December 2026/)
    assert.ok(
      policyStatus(policy).some(
        ([label, value]) => label === 'Adopted' && value === '24 December 2026',
      ),
    )
  }
})

test('search needs every word, and ignores accents and case', () => {
  const search = (query) => ids(searchPolicies(POLICY_LIBRARY, query))
  assert.equal(search('  ').length, 27)
  const safeguarding = search('SAFEGUARDING')
  assert.ok(safeguarding.includes('safeguarding'))
  assert.ok(safeguarding.includes('child-safeguarding'))
  // Category names are searched too, so the whole conduct group matches.
  assert.ok(safeguarding.includes('code-of-conduct'))
  assert.ok(!safeguarding.includes('pool-badges'))
  assert.ok(search('harassment').includes('safeguarding'))
  assert.ok(search('badges').includes('pool-badges'))
  assert.ok(search('lcoy host').includes('lcoy-policy'))
  assert.deepEqual(search('focal election').sort(), [
    'election-process-guidelines',
    'focal-point-mandate',
  ])
  assert.deepEqual(search('zzz nothing'), [])
})

test('every policy has what its own page needs', () => {
  for (const policy of POLICY_LIBRARY) {
    assert.match(policy.id, /^[a-z0-9-]+$/)
    assert.ok(policy.covers.length, policy.id)
    assert.ok(policyStatus(policy).length, policy.id)
    assert.doesNotMatch(policyDateLine(policy), /undefined|NaN/, policy.id)
    assert.equal(policyHref(policy), policy.href)
    for (const related of policy.related) {
      assert.ok(find(related), `${policy.id} links to ${related}`)
      assert.notEqual(related, policy.id)
    }
  }
  for (const id of policyLibraryPayload().registrationIds) assert.ok(find(id))
  assert.equal(policyTitle(find('code-of-conduct')), 'Code of Conduct')
  assert.equal(policyHref(find('principles'), 'FR'), null)
})

test('dates keep only the precision the document gives', () => {
  assert.equal(formatPolicyDate('2014'), '2014')
  assert.equal(formatPolicyDate('2027-01'), 'January 2027')
  assert.equal(formatPolicyDate('2025-02-03'), '3 February 2025')
  assert.equal(policyDateLine(find('code-of-conduct')), 'Issue 2, Feb 2025')
  assert.equal(policyDateLine({ adopted: '2014' }), 'Adopted 2014')
})

test('flags mark drafts, reforms, past mandates and reviews due within a month', () => {
  const flag = (id, date) => policyFlag(find(id), Date.parse(date))
  assert.equal(flag('rcoy-policy', '2026-12-23'), 'Draft')
  assert.equal(flag('focal-point-mandate', '2026-12-23'), '')
  assert.equal(flag('election-process-guidelines', '2026-12-23'), '')
  // The reform flag itself stays available for future reforms.
  assert.equal(
    policyFlag({ ...find('focal-point-mandate'), underReform: true }),
    'Under reform',
  )
  assert.equal(flag('cop30-cct-mandate', '2026-12-23'), 'Past conference')
  assert.equal(flag('code-of-conduct', '2026-11-30'), '')
  assert.equal(flag('code-of-conduct', '2026-12-23'), 'Review due Jan 2027')
  assert.equal(flag('code-of-conduct', '2027-03-01'), 'Review due Jan 2027')
  assert.equal(flag('membership', '2026-12-23'), '')
})

test('a draft is never presented as adopted', () => {
  const status = policyStatus(find('rcoy-policy'))
  assert.deepEqual(status[0], ['Status', 'Draft Version 0.1, not yet adopted'])
  assert.ok(!status.some(([label]) => label === 'Current issue'))
})

test('the language choice falls back to English when storage is blocked', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const stub = (getItem) =>
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem },
    })
  try {
    stub(() => 'FR')
    assert.equal(readPolicyLanguage(), 'FR')
    stub(() => 'xx')
    assert.equal(readPolicyLanguage(), 'EN')
    stub(() => {
      throw new Error('blocked')
    })
    assert.equal(readPolicyLanguage(), 'EN')
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  }
})

test('group pages get the right policies', () => {
  assert.deepEqual(ids(policiesForGroup('coy')), [
    'lcoy-policy',
    'rcoy-policy',
    'liaison-guidelines',
    'youth-pavilion',
    'wg-contact-point-mandate',
    'code-of-conduct',
    'safeguarding',
  ])
  assert.deepEqual(ids(policiesForGroup('conflict-of-interest')), [
    'conflict-of-interest',
    'wg-contact-point-mandate',
    'code-of-conduct',
    'safeguarding',
  ])
  for (const group of WORKING_GROUPS) {
    const list = ids(policiesForGroup(group.slug))
    for (const id of [
      'wg-contact-point-mandate',
      'code-of-conduct',
      'safeguarding',
    ])
      assert.ok(list.includes(id), group.slug + ' ' + id)
  }
  assert.deepEqual(policiesForGroup('not-a-group'), [])
})

test('payload exposes filter options', () => {
  const payload = policyLibraryPayload()
  assert.equal(payload.items.length, 27)
  assert.equal(payload.categories.length, 6)
  assert.equal(payload.years[0].id, '2026')
  assert.deepEqual(policyLibraryPayload({ group: 'gender' }).items.length, 3)
})

test('no page code carries library content, which is for signed-in members', async () => {
  const directory = new URL('../src/', import.meta.url)
  const files = (await readdir(directory, { recursive: true })).filter((file) =>
    /\.[jt]sx?$/.test(file),
  )
  for (const file of files) {
    const code = await readFile(
      new URL(file.replaceAll('\\', '/'), directory),
      'utf8',
    )
    assert.doesNotMatch(code, /server\/lib\/policy(Library|Details)/, file)
    for (const policy of POLICY_LIBRARY)
      assert.ok(!code.includes(policy.summary), `${file}: ${policy.id}`)
  }
})

test('the policies styles leave the Policy news search bar alone', async () => {
  assert.match(await read('src/pages/PolicyNews.jsx'), /policyTools/)
  const directory = new URL('../src/styles/parts/', import.meta.url)
  for (const file of await readdir(directory)) {
    const css = (await read(`src/styles/parts/${file}`)).replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    )
    for (const [, selectors] of css.matchAll(/([^{}]+)\{/g))
      for (const selector of selectors.split(','))
        if (selector.includes('.policyTools'))
          assert.match(selector.trim(), /^\.explorePage /, file)
  }
})
