import assert from 'node:assert/strict'
import test from 'node:test'
import { GYS_LINKS, gysLinksFor } from '../src/content/gysLinks.js'

test('GYS links are https, unique and labelled', () => {
  const ids = new Set()
  for (const link of GYS_LINKS) {
    assert.equal(new URL(link.href).protocol, 'https:')
    assert.ok(link.label && link.id)
    assert.ok(!ids.has(link.id))
    ids.add(link.id)
  }
})

test('member and public pages draw from the same list', () => {
  assert.deepEqual(
    gysLinksFor('member').map((link) => link.label),
    ['Join the GYS community (WhatsApp)', 'GYS Linktree', 'GYS 2026 statement'],
  )
  assert.deepEqual(
    gysLinksFor('public', 'resources').map((link) => link.id),
    ['linktree', 'statement-2026'],
  )
  assert.deepEqual(
    gysLinksFor('public', 'community').map((link) => link.id),
    ['whatsapp'],
  )
})
