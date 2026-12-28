// Read-only client for the Negotiations MCP (Streamable HTTP, stateless).
// The bearer token is read from NEGOTIATIONS_MCP_TOKEN_FILE on every call so
// a rotated token is picked up without a restart. The token is never logged.
import { readFileSync } from 'node:fs'

export const DEFAULT_NEGOTIATIONS_MCP_URL =
  'https://negotiations-brain.gycailabs.org/mcp'

// Only these read tools may be called. Workspace tools (get_workspace_context)
// and every write or ingest tool are refused before any request is made, so a
// private working-group workspace can never enter a Hub feed.
export const ALLOWED_TOOLS = Object.freeze([
  'list_documents',
  'list_text_lineage',
  'compare_draft_versions',
  'list_youth_mentions',
  'search_publisher_signals',
  'read_passages',
  'read_document_version',
  'track_status',
  'workspace_status',
])

const PROTOCOL_VERSION = '2025-06-18'

export class NegotiationsMcpError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'NegotiationsMcpError'
    this.code = code
  }
}

export function readToken(env = process.env) {
  if (env.NEGOTIATIONS_MCP_TOKEN_FILE) {
    let raw
    try {
      raw = readFileSync(env.NEGOTIATIONS_MCP_TOKEN_FILE, 'utf8')
    } catch {
      throw new NegotiationsMcpError(
        'token_unavailable',
        'The Negotiations MCP token file cannot be read.',
      )
    }
    const token = raw.trim()
    if (token) return token
  }
  if (env.NEGOTIATIONS_MCP_TOKEN) return String(env.NEGOTIATIONS_MCP_TOKEN)
  throw new NegotiationsMcpError(
    'token_unavailable',
    'No Negotiations MCP token is configured.',
  )
}

export function negotiationsMcpConfigured(env = process.env) {
  try {
    readToken(env)
    return true
  } catch {
    return false
  }
}

function parseBody(text, contentType) {
  if (String(contentType || '').includes('text/event-stream')) {
    const lines = String(text)
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean)
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      try {
        const parsed = JSON.parse(lines[index])
        if (parsed && (parsed.result || parsed.error)) return parsed
      } catch {
        // keep looking
      }
    }
    throw new NegotiationsMcpError('bad_response', 'Unreadable MCP stream.')
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new NegotiationsMcpError('bad_response', 'Unreadable MCP response.')
  }
}

export function toolPayload(result) {
  if (result?.structuredContent && typeof result.structuredContent === 'object')
    return result.structuredContent
  const text = result?.content?.find?.((item) => item?.type === 'text')?.text
  if (typeof text === 'string') {
    try {
      return JSON.parse(text)
    } catch {
      return { text }
    }
  }
  return {}
}

export function createNegotiationsMcpClient({
  env = process.env,
  fetchImpl = globalThis.fetch,
  timeoutMs = 60_000,
} = {}) {
  const url = String(env.NEGOTIATIONS_MCP_URL || DEFAULT_NEGOTIATIONS_MCP_URL)
  let id = 0
  let calls = 0

  async function rpc(method, params) {
    const token = readToken(env)
    id += 1
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let response
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'mcp-protocol-version': PROTOCOL_VERSION,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
        signal: controller.signal,
      })
    } catch (error) {
      throw new NegotiationsMcpError(
        error?.name === 'AbortError' ? 'timeout' : 'network',
        'The Negotiations MCP could not be reached.',
      )
    } finally {
      clearTimeout(timer)
    }
    if (response.status === 401 || response.status === 403)
      throw new NegotiationsMcpError(
        'unauthorized',
        'The Negotiations MCP refused the Hub token.',
      )
    if (!response.ok)
      throw new NegotiationsMcpError(
        `http_${response.status}`,
        'The Negotiations MCP returned an error.',
      )
    const body = parseBody(
      await response.text(),
      response.headers?.get?.('content-type'),
    )
    if (body.error)
      throw new NegotiationsMcpError(
        'rpc_error',
        String(body.error.message || 'MCP error').slice(0, 200),
      )
    return body.result
  }

  return {
    get calls() {
      return calls
    },
    async callTool(name, args = {}) {
      if (!ALLOWED_TOOLS.includes(name))
        throw new NegotiationsMcpError(
          'tool_not_allowed',
          `The Hub does not call ${name}.`,
        )
      calls += 1
      const result = await rpc('tools/call', { name, arguments: args })
      if (result?.isError)
        throw new NegotiationsMcpError(
          'tool_error',
          String(toolPayload(result)?.text || 'Tool error').slice(0, 200),
        )
      return toolPayload(result)
    },
  }
}
