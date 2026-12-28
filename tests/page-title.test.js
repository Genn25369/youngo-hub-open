import assert from 'node:assert/strict'
import test from 'node:test'
import { tabTitle } from '../src/lib/pageTitle.js'

test('the browser tab is named after the page heading', () => {
  assert.equal(tabTitle('Calendar'), 'Calendar · YOUNGO Hub')
  assert.equal(
    tabTitle(' Global Youth\nStatement '),
    'Global Youth Statement · YOUNGO Hub',
  )
})

test('a page without a heading yet keeps the plain Hub name', () => {
  assert.equal(tabTitle(''), 'YOUNGO Hub')
  assert.equal(tabTitle(undefined), 'YOUNGO Hub')
})
