import { useEffect, useState } from 'react'
import { TbCheck as Check, TbCopy as Copy, TbKey as Key } from 'react-icons/tb'
import { apiPost, useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import {
  GATE_COPY,
  TOOL_COPY,
  jsonSnippet,
  pipelineSteps,
  tomlSnippet,
} from '../lib/agentConnect.js'
import { A, Button, ErrorCard, PageHeader, Section } from '../components/ui.jsx'

function CopyBlock({ label, value }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="stackSm">
      <div className="rowBetween">
        <span className="meta">{label}</span>
        <Button
          sm
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(value).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1600)
            })
          }}
        >
          {copied ? (
            <Check size={16} strokeWidth={1.75} aria-hidden />
          ) : (
            <Copy size={16} strokeWidth={1.75} aria-hidden />
          )}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <textarea
        className="textarea agentSnippet"
        readOnly
        aria-label={label}
        rows={8}
        value={value}
      />
    </div>
  )
}

export function AgentConnect() {
  const { account } = useAccount()
  const query = useApi('/member/agent', [account?.id])
  const loading = query.loading
  const loadError = query.error
  const payload = !loading && !loadError ? query.data : null
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [minted, setMinted] = useState(null)
  const secret =
    payload?.eligible &&
    payload.keys?.some(
      (item) =>
        item.id === minted?.id &&
        !item.revokedAt &&
        Date.parse(item.expiresAt) > Date.now(),
    )
      ? minted?.key || ''
      : ''
  const [snippetKind, setSnippetKind] = useState('json')

  const load = () => {
    setMinted(null)
    setPassword('')
    setError('')
    query.retry()
  }

  useEffect(() => {
    if (loadError || query.data?.eligible === false) {
      setMinted(null)
      setPassword('')
    }
  }, [loadError, query.data])

  const createKey = async (event) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const created = await apiPost('/member/agent/keys', {
        currentPassword: password,
      })
      setMinted({ key: created.key || '', id: created.id })
      setPassword('')
      query.retry()
    } catch (createError) {
      setMinted(null)
      setPassword('')
      setError(createError.message)
      if ([401, 403].includes(createError.status)) query.retry()
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (id) => {
    if (!password) {
      setError('Enter your current password, then revoke the key.')
      return
    }
    setError('')
    setBusy(true)
    try {
      await apiPost(`/member/agent/keys/${id}/revoke`, {
        currentPassword: password,
      })
      setPassword('')
      setMinted(null)
      query.retry()
    } catch (revokeError) {
      setMinted(null)
      setPassword('')
      setError(revokeError.message)
      if ([401, 403].includes(revokeError.status)) query.retry()
    } finally {
      setBusy(false)
    }
  }

  const steps = pipelineSteps({ signedIn: Boolean(account), payload })
  const mcpUrl =
    payload?.mcpUrl || 'https://youngo-mcp-production.up.railway.app/mcp'
  const snippet =
    snippetKind === 'toml'
      ? tomlSnippet(mcpUrl, secret)
      : jsonSnippet(mcpUrl, secret)

  if (!account) {
    return (
      <div className="stack">
        <PageHeader
          icon={Key}
          title="Connect an agent"
          description="Mandate holders connect their own AI agent as their Hub account."
        />
        <ol className="agentPipeline">
          {steps.map((step, index) => (
            <li key={step.id} className="agentStep" data-state={step.state}>
              <span className="agentStepIndex" aria-hidden>
                {index + 1}
              </span>
              <div>
                <strong>{step.title}</strong>
                <p className="meta">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <p>
          <A href="/" className="btn btn-primary">
            Sign in
          </A>
        </p>
      </div>
    )
  }

  return (
    <div className="stack">
      <PageHeader
        icon={Key}
        title="Connect an agent"
        description="A personal key lets your own agent act as this Hub account. The secret is shown once."
      />
      {query.data && !loadError && (
        <Button disabled={loading || busy} onClick={load}>
          Refresh connection
        </Button>
      )}
      {loading && (
        <p className="meta" role="status">
          Checking this account…
        </p>
      )}
      {loadError && <ErrorCard message={loadError} onRetry={load} />}

      <ol className="agentPipeline">
        {steps.map((step, index) => (
          <li key={step.id} className="agentStep" data-state={step.state}>
            <span className="agentStepIndex" aria-hidden>
              {step.state === 'done' ? (
                <Check size={16} strokeWidth={2} />
              ) : (
                index + 1
              )}
            </span>
            <div>
              <strong>{step.title}</strong>
              <p className="meta">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      {payload?.gate && !payload.eligible && (
        <Section label="Closed gate">
          <p>
            {GATE_COPY[payload.gate] || 'This account cannot connect an agent.'}
          </p>
        </Section>
      )}

      {payload?.connectorRole === 'member' && (
        <Section label="This key can file">
          <p>
            Drafts for a role, a meeting, and a selection. A person confirms a
            role and publishes a selection. This key cannot do either.
          </p>
        </Section>
      )}

      {payload?.claims?.length > 0 && (
        <Section label="This key can see">
          <p>
            {payload.connectorRole === 'operator'
              ? 'Hub operator tools, plus any active mandate claims on this account.'
              : payload.connectorRole === 'focal_point'
                ? 'Focal point counts for the constituency.'
                : 'Working groups on this mandate.'}
          </p>
          <ul className="profileList">
            {payload.claims.map((claim) => (
              <li key={`${claim.kind}-${claim.wgSlug || 'constituency'}`}>
                {claim.wgName || claim.title || claim.kind}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {payload?.tools?.length > 0 && (
        <Section label="Tools the agent may call">
          <ul className="profileList">
            {payload.tools.map((name) => (
              <li key={name}>
                <code>{name}</code>
                {TOOL_COPY[name] ? ` — ${TOOL_COPY[name]}` : ''}
              </li>
            ))}
          </ul>
          <p className="meta">
            Publishing Hub content, membership review, and speaking as YOUNGO
            stay on the website.
          </p>
        </Section>
      )}

      {payload?.eligible && (
        <>
          <Section label="Keys">
            {payload.keysUnavailable ? (
              <p className="meta">Agent keys need the Hub database.</p>
            ) : payload.keys?.length ? (
              <ul className="profileList">
                {payload.keys.map((item) => (
                  <li key={item.id}>
                    <code>{item.prefix}</code>
                    {item.revokedAt
                      ? ' revoked'
                      : ` until ${new Date(item.expiresAt).toLocaleDateString()}`}
                    {!item.revokedAt && (
                      <Button
                        sm
                        disabled={busy}
                        onClick={() => revoke(item.id)}
                      >
                        Revoke
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="meta">No keys yet.</p>
            )}
          </Section>
          {payload.passwordChangeRequired ? (
            <Section label="Password">
              <p>Change the account password before connecting an agent.</p>
              <A href="/profile" className="btn btn-primary">
                Open profile
              </A>
            </Section>
          ) : (
            <form className="stack" onSubmit={createKey}>
              <label className="field">
                Current password
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </label>
              {error && <p className="formError">{error}</p>}
              <Button variant="primary" type="submit" disabled={busy}>
                Create key
              </Button>
            </form>
          )}
          {(secret || payload.keys?.some((item) => !item.revokedAt)) && (
            <Section label={secret ? 'Copy this once' : 'Connector snippet'}>
              {secret ? (
                <p>
                  This secret is not shown again. Put it in the agent config and
                  then leave this page.
                </p>
              ) : (
                <p className="meta">
                  The secret was shown once. The URL below is the YOUNGO
                  connector. Create a new key to get a fresh snippet.
                </p>
              )}
              <p className="meta">
                Works with agents that reach remote MCP servers with an
                authorization header. Choose the format your agent uses.
              </p>
              <div className="rowGap">
                <Button
                  sm
                  variant={snippetKind === 'json' ? 'primary' : 'secondary'}
                  type="button"
                  onClick={() => setSnippetKind('json')}
                >
                  JSON
                </Button>
                <Button
                  sm
                  variant={snippetKind === 'toml' ? 'primary' : 'secondary'}
                  type="button"
                  onClick={() => setSnippetKind('toml')}
                >
                  TOML
                </Button>
              </div>
              <CopyBlock
                label={
                  snippetKind === 'toml'
                    ? 'MCP settings (TOML)'
                    : 'MCP settings (JSON)'
                }
                value={snippet}
              />
              {secret && (
                <Button type="button" onClick={() => setMinted(null)}>
                  I have copied it
                </Button>
              )}
            </Section>
          )}
        </>
      )}
    </div>
  )
}
