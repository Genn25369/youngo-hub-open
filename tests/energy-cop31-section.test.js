import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('the energy section shows accepted COP31 additions and keeps channels in the workspace', async () => {
  const group = await readFile(
    new URL('../src/pages/GroupDetail.jsx', import.meta.url),
    'utf8',
  )
  const panel = await readFile(
    new URL('../src/components/EnergyGroupPanel.jsx', import.meta.url),
    'utf8',
  )
  const notes = await readFile(
    new URL('../src/content/energyCop31Briefing.js', import.meta.url),
    'utf8',
  )
  const workspace = await readFile(
    new URL('../src/pages/Workspace.jsx', import.meta.url),
    'utf8',
  )
  assert.match(group, /slug === 'energy'/)
  assert.match(panel, /ENERGY_COP31_ADDITIONS/)
  assert.match(notes, /35% of global final energy consumption/)
  assert.match(notes, /Contact Points still clear/)
  assert.equal(panel.includes('WhatsApp'), false)
  assert.match(notes, /WhatsApp community/)
  assert.match(workspace, /EnergyMemberSteps/)
})
