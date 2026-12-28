import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('working group briefing panel is wired without treating an update as a position', async () => {
  const workspace = await read('src/pages/Workspace.jsx')
  const component = await read('src/components/CollectiveBriefing.jsx')

  assert.match(workspace, /<CollectiveBriefing\b/)
  assert.match(component, /\/member\/collective\//)
  assert.match(component, /caveat/)
  assert.match(component, /File proposal/)
  assert.match(component, /Accept/)
  assert.equal(component.includes('official position'), false)
  assert.equal(component.includes('WG adopted'), false)
})
