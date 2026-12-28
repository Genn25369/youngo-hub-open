import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { createYoungoMcpServer } from '../mcp-youngo/server.mjs'

test('personal MCP handshakes and exposes only the tools returned by the scoped gateway', async (t) => {
  let calls = 0
  const gateway = http.createServer(async (req, res) => {
    calls++
    assert.equal(req.url, '/api/agent/v1/call')
    assert.equal(req.headers.authorization, 'Bearer synthetic-service-token')
    assert.equal(req.headers['x-youngo-key'], 'synthetic-personal-key')
    let body = ''
    for await (const chunk of req) body += chunk
    assert.equal(JSON.parse(body).tool, 'describe_tools')
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ tools: ['whoami', 'list_my_groups'] }))
  })
  gateway.listen(0, '127.0.0.1')
  await once(gateway, 'listening')
  t.after(() => new Promise((resolve) => gateway.close(resolve)))
  const server = createYoungoMcpServer({
    env: {
      HUB_ORIGIN: `http://127.0.0.1:${gateway.address().port}`,
      HUB_AGENT_GATEWAY_TOKEN: 'synthetic-service-token',
    },
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  async function rpc(method, params) {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/mcp`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer synthetic-personal-key',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      },
    )
    assert.equal(response.status, 200)
    return response.json()
  }
  const init = await rpc('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'ci', version: '1' },
  })
  assert.equal(init.result.serverInfo.name, 'youngo')
  const listed = await rpc('tools/list')
  assert.deepEqual(listed.result.tools.map((tool) => tool.name).sort(), [
    'list_my_groups',
    'whoami',
  ])
  assert.ok(calls > 0)
  assert.ok(!JSON.stringify(listed).includes('synthetic-service-token'))
})
