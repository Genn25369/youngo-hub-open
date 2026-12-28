import assert from 'node:assert/strict'
import test from 'node:test'
import {
  parseSubmissionLinks,
  submissionMissionAccess,
  stocktakeTargets,
  targetKey,
  validateStocktake,
} from '../shared/stocktake2026.js'
import {
  listStocktakeSubmissions,
  saveStocktakeSubmissions,
} from '../server/lib/stocktake2026.js'

test('Mitigation and Technology file on the Energy record', () => {
  const targets = stocktakeTargets([
    { kind: 'wg_contact', wgSlug: 'energy', wgName: 'Energy' },
    { kind: 'wg_contact', wgSlug: 'mitigation', wgName: 'Mitigation' },
    { kind: 'wg_contact', wgSlug: 'technology', wgName: 'Technology' },
    { kind: 'focal_point', wgSlug: null, wgName: null },
  ])
  assert.deepEqual(
    targets.map((item) => targetKey(item)),
    ['energy:', 'energy:mitigation', 'energy:technology'],
  )
})

test('a focal point has no group pack', () => {
  assert.deepEqual(
    stocktakeTargets([{ kind: 'focal_point', wgSlug: null, wgName: null }]),
    [],
  )
})

test('a contact point can file the five-part record for their group', () => {
  const targets = stocktakeTargets([
    { kind: 'wg_contact', wgSlug: 'coy', wgName: 'Conference of Youth' },
  ])
  const parsed = validateStocktake(
    {
      target: 'coy:',
      confirmer: 'Example Person 14',
      focus: 'LCOY support through 2026.',
      links: 'https://www.youngohub.org/about/coy',
      cop31: 'Held the conference record.',
      towardCop32: 'Carry the host notes forward.',
    },
    targets,
  )
  assert.equal(parsed.ok, true)
  assert.equal(parsed.value.slug, 'coy')
  assert.equal(parsed.value.links.includes('https://'), true)
})

test('the submissions mission uses active, verified 2026 mandate claims', () => {
  const account = {
    isVerified: true,
    mandate: {
      sourceYear: 2026,
      emailVerified: true,
      claims: [
        { kind: 'wg_contact', wgSlug: 'ace', status: 'active' },
        { kind: 'wg_contact', wgSlug: 'finance', status: 'pending_email' },
        { kind: 'focal_point', status: 'active' },
      ],
    },
  }
  assert.deepEqual(submissionMissionAccess(account).targets.map(targetKey), [
    'ace:',
  ])
  assert.equal(submissionMissionAccess(account).focalPoint, true)
  const denied = { targets: [], focalPoint: false }
  assert.deepEqual(
    submissionMissionAccess({ ...account, isVerified: false }),
    denied,
  )
  assert.deepEqual(submissionMissionAccess({ ...account, isNgo: true }), denied)
  assert.deepEqual(
    submissionMissionAccess({
      ...account,
      mandate: { ...account.mandate, emailVerified: false },
    }),
    denied,
  )
  assert.deepEqual(
    submissionMissionAccess({
      ...account,
      mandate: { ...account.mandate, blocked: 'rejected' },
    }),
    denied,
  )
})

test('mission service rejects out-of-scope writes before accessing reports', async () => {
  const account = {
    isVerified: true,
    mandate: {
      sourceYear: 2026,
      emailVerified: true,
      claims: [{ kind: 'wg_contact', wgSlug: 'mitigation', status: 'active' }],
    },
  }
  for (const target of ['energy:', 'energy:technology', 'finance:']) {
    await assert.rejects(saveStocktakeSubmissions(account, { target }), {
      status: 403,
    })
  }
  const focalPoint = {
    ...account,
    mandate: {
      ...account.mandate,
      claims: [{ kind: 'focal_point', status: 'active' }],
    },
  }
  await assert.rejects(
    saveStocktakeSubmissions(focalPoint, { target: 'energy:mitigation' }),
    { status: 403 },
  )
  assert.deepEqual(await listStocktakeSubmissions({ isVerified: true }), {
    targets: [],
    reviewTargets: [],
    reports: [],
  })
})

test('mission accepts unique public link URLs or an explicit zero report', () => {
  assert.deepEqual(
    parseSubmissionLinks(
      'https://example.org/final\r\n\r\nhttps://EXAMPLE.org/final\nhttps://example.org/joint#text',
      false,
    ),
    {
      links: ['https://example.org/final', 'https://example.org/joint#text'],
    },
  )
  assert.deepEqual(parseSubmissionLinks('', true), { links: [] })
  for (const input of [
    '',
    'javascript:alert(1)',
    'https://user:pass@example.org',
    'https://example.org/a b',
    'https:\\example.org/a',
  ]) {
    assert.ok(parseSubmissionLinks(input, false).error)
  }
  assert.ok(parseSubmissionLinks('https://example.org/final', true).error)
})
