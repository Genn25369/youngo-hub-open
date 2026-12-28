import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  buildWhoami,
  decideEligibility,
  DEFAULT_YOUNGO_MCP_URL,
  hashAgentKey,
  isDemoEmail,
  mintAgentSecret,
  projectJoiners,
  publicMcpUrl,
  whoamiHasPrivateFields,
} from '../server/lib/agentKeys.js'
import { classifyTool } from '../server/lib/agentGateway.js'
import {
  jsonSnippet,
  pipelineSteps,
  shouldOfferAgentConnect,
  tomlSnippet,
} from '../src/lib/agentConnect.js'

const operatorIds = new Set(['11111111-1111-4111-8111-111111111111'])

function account(overrides) {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'person@example.org',
    role: 'member',
    entity_type: 'individual',
    hub_access_status: 'active',
    membership_status: 'active',
    ...overrides,
  }
}

const activePlan = {
  matched: true,
  emailVerified: true,
  blocked: null,
  claims: [
    {
      kind: 'wg_contact',
      wgSlug: 'ace',
      wgName: 'ACE',
      status: 'active',
    },
  ],
}

test('agent key material stores a hash and a short prefix', () => {
  const minted = mintAgentSecret()
  assert.notEqual(minted.tokenHash, minted.secret)
  assert.equal(minted.tokenHash, hashAgentKey(minted.secret))
  assert.ok(minted.secret.startsWith(minted.prefix))
  assert.ok(minted.prefix.length < minted.secret.length)
  assert.equal(minted.prefix.includes(minted.secret), false)
})

test('demo accounts stay ineligible even on the operator allowlist', () => {
  const demo = account({
    id: '11111111-1111-4111-8111-111111111111',
    email: 'demo-admin@youngo.demo',
    role: 'admin',
  })
  assert.equal(isDemoEmail(demo.email), true)
  const decision = decideEligibility(demo, {
    operatorIds,
    plan: { matched: false, claims: [] },
  })
  assert.equal(decision.ok, false)
  assert.equal(decision.gate, 'demo_account')
})

test('only an allowlisted admin is an operator', () => {
  const admin = account({
    id: '33333333-3333-4333-8333-333333333333',
    role: 'admin',
  })
  assert.equal(
    decideEligibility(admin, {
      operatorIds,
      plan: { matched: false, claims: [] },
    }).gate,
    'operator_required',
  )
  const named = account({
    id: '11111111-1111-4111-8111-111111111111',
    role: 'admin',
  })
  const decision = decideEligibility(named, {
    operatorIds,
    plan: { matched: false, claims: [] },
  })
  assert.equal(decision.ok, true)
  assert.equal(decision.connectorRole, 'operator')
})

test('public MCP URL trims a trailing slash', () => {
  assert.equal(
    publicMcpUrl({ YOUNGO_MCP_PUBLIC_URL: 'https://example.test/mcp/' }),
    'https://example.test/mcp',
  )
  assert.equal(publicMcpUrl({}), DEFAULT_YOUNGO_MCP_URL)
})

test('mandate holders are offered the connect pipeline', () => {
  assert.equal(shouldOfferAgentConnect({ role: 'wg_contact' }), true)
  assert.equal(shouldOfferAgentConnect({ role: 'focal_point' }), true)
  assert.equal(shouldOfferAgentConnect({ role: 'member' }), false)
  assert.equal(
    shouldOfferAgentConnect({
      role: 'member',
      access: { wgAssignments: [{ wgSlug: 'ace' }] },
    }),
    true,
  )
})

test('pending email keeps the pipeline on the confirm-inbox step', () => {
  const steps = pipelineSteps({
    signedIn: true,
    payload: {
      eligible: false,
      gate: 'pending_email',
      connectorRole: null,
      keys: [],
    },
  })
  assert.equal(steps.find((step) => step.id === 'roster').state, 'done')
  assert.equal(steps.find((step) => step.id === 'email').state, 'current')
  assert.equal(steps.find((step) => step.id === 'key').state, 'waiting')
})

test('JSON snippet carries the personal bearer key', () => {
  const config = JSON.parse(
    jsonSnippet('https://example.test/mcp', 'yk_live_secret'),
  )
  assert.deepEqual(config.mcpServers.youngo, {
    url: 'https://example.test/mcp',
    headers: { Authorization: 'Bearer yk_live_secret' },
  })
})

test('TOML snippet carries the personal bearer key', () => {
  const text = tomlSnippet('https://example.test/mcp', 'yk_live_secret')
  assert.equal(text.includes('Authorization = "Bearer yk_live_secret"'), true)
  assert.equal(text.includes('url = "https://example.test/mcp"'), true)
})

test('a verified contact point is eligible and a pending email is not', () => {
  const contact = account({ role: 'wg_contact' })
  const ready = decideEligibility(contact, { operatorIds, plan: activePlan })
  assert.equal(ready.ok, true)
  assert.equal(ready.connectorRole, 'contact_point')
  const pending = decideEligibility(contact, {
    operatorIds,
    plan: {
      matched: true,
      emailVerified: false,
      blocked: null,
      claims: [{ ...activePlan.claims[0], status: 'pending_email' }],
    },
  })
  assert.equal(pending.ok, false)
  assert.equal(pending.gate, 'pending_email')
})

test('whoami stays free of private account fields', () => {
  const payload = buildWhoami({
    accountId: '22222222-2222-4222-8222-222222222222',
    displayName: 'Contact',
    connectorRole: 'contact_point',
    claims: activePlan.claims,
    tools: ['whoami', 'list_my_groups'],
  })
  assert.equal(whoamiHasPrivateFields(payload), false)
  assert.equal(payload.email, undefined)
  assert.equal(payload.phone, undefined)
  assert.equal(payload.gender, undefined)
  assert.equal(payload.capabilities, undefined)
})

test('unknown connector tools are rejected instead of forwarded', () => {
  assert.equal(classifyTool('transition', ['whoami']), 'unknown')
  assert.equal(classifyTool('publish', ['whoami']), 'unknown')
  assert.equal(classifyTool('record_assignment', ['whoami']), 'unknown')
  assert.equal(classifyTool('list_wg_joiners', ['whoami']), 'forbidden')
  assert.equal(classifyTool('describe_tools', ['whoami']), 'describe')
})

test('joiner projection drops email and account id', () => {
  const projected = projectJoiners([
    {
      account_id: 'secret-id',
      email: 'hidden@example.org',
      member_status: 'verified',
      wg_interests: ['ace'],
      name: 'Visible',
      role_in_wg: 'member',
      status: 'active',
      joined_at: '2026-09-01T00:00:00.000Z',
    },
  ])
  const encoded = JSON.stringify(projected)
  assert.equal(encoded.includes('hidden@example.org'), false)
  assert.equal(encoded.includes('secret-id'), false)
  assert.equal(encoded.includes('wg_interests'), false)
  assert.deepEqual(projected.joiners[0], {
    displayName: 'Visible',
    roleInWg: 'member',
    status: 'active',
    joinedAt: '2026-09-01T00:00:00.000Z',
  })
})

test('youngo MCP does not open a database', async () => {
  const source = await readFile(
    new URL('../mcp-youngo/server.mjs', import.meta.url),
    'utf8',
  )
  assert.doesNotMatch(source, /from ['"]pg['"]/)
  assert.doesNotMatch(source, /getPool/)
  assert.doesNotMatch(source, /DATABASE_URL/)
  assert.doesNotMatch(source, /MCP_ALLOW_ANONYMOUS/)
  assert.match(source, /X-Youngo-Key/)
})

test('Hub website exposes a mandate-holder connector status route', async () => {
  const source = await readFile(
    new URL('../server/routes/member/agentKeys.js', import.meta.url),
    'utf8',
  )
  assert.match(source, /router\.get\('\/agent'/)
  assert.match(source, /mcpUrl/)
  const page = await readFile(
    new URL('../src/pages/AgentConnect.jsx', import.meta.url),
    'utf8',
  )
  assert.match(page, /\/member\/agent/)
  assert.match(page, /pipeline/)
})
