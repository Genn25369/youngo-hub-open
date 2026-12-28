import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  GUARDIAN_CONSENT_STATEMENT,
  retentionCutoff,
  validateGuardianEnquiry,
} from '../shared/guardianEnquiry.js'

const guardian = {
  guardianName: 'Ada Guardian',
  guardianEmail: 'Ada.Guardian@example.org',
  relationship: 'parent',
  guardianAuthority: true,
  firstName: 'Should Not Be Stored',
  dateOfBirth: '2014-01-01',
  phone: '+41 79 000 00 00',
  email: 'child@example.org',
  password: 'not-a-child-password',
}

describe('guardian pathway', () => {
  it('stores only the guardian fields', () => {
    const result = validateGuardianEnquiry(guardian)
    assert.deepEqual(Object.keys(result.data).sort(), [
      'consentStatement',
      'consentedAt',
      'guardianEmail',
      'guardianName',
      'relationship',
    ])
    assert.equal(result.data.guardianEmail, 'ada.guardian@example.org')
    assert.equal(result.data.guardianName, 'Ada Guardian')
    assert.equal(result.data.relationship, 'parent')
    assert.equal(result.data.consentStatement, GUARDIAN_CONSENT_STATEMENT)
    assert.equal(result.data.firstName, undefined)
    assert.equal(result.data.dateOfBirth, undefined)
    assert.equal(JSON.stringify(result.data).includes('2014-01-01'), false)
    assert.equal(
      JSON.stringify(result.data).includes('child@example.org'),
      false,
    )
  })

  it('requires each guardian field', () => {
    const result = validateGuardianEnquiry({})
    assert.equal(result.data, undefined)
    assert.ok(result.fields.guardianName)
    assert.ok(result.fields.guardianEmail)
    assert.ok(result.fields.relationship)
    assert.ok(result.fields.guardianAuthority)
  })

  it('rejects addresses that would smuggle mailto parameters', () => {
    for (const guardianEmail of [
      'ada@example.org?cc=x@evil.test',
      'ada&bcc=x@example.org',
      'ada@example',
      'ada@-example.org',
    ]) {
      const result = validateGuardianEnquiry({ ...guardian, guardianEmail })
      assert.ok(result.fields?.guardianEmail, guardianEmail)
    }
  })

  it('accepts a legal guardian', () => {
    const result = validateGuardianEnquiry({
      ...guardian,
      relationship: 'legal_guardian',
    })
    assert.equal(result.data.relationship, 'legal_guardian')
  })

  it('drops automated posts', () => {
    const result = validateGuardianEnquiry({
      ...guardian,
      hpWebsite: 'http://spam',
    })
    assert.equal(result.honeypot, true)
    assert.equal(result.data, undefined)
  })

  it('keeps requests for 12 months', () => {
    const now = new Date('2026-10-10T12:00:00.000Z')
    const cutoff = retentionCutoff(now)
    assert.equal(cutoff.getMonth(), now.getMonth())
    assert.equal(cutoff.getFullYear(), now.getFullYear() - 1)
  })
})
