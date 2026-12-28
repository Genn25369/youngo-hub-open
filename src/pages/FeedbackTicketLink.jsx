// /feedback/t/<token>: a signed-out reporter's view of their ticket, opened
// from the team's email. The link is the only credential, so this page shows
// nothing beyond their own text and the team's messages.
import { useCallback, useEffect, useState } from 'react'
import { apiPost } from '../lib/api.js'
import { ReporterTicket } from '../components/MyFeedback.jsx'
import { ThemedLogo } from '../components/Brand.jsx'

async function load(token) {
  const res = await fetch(`/api/feedback/t/${encodeURIComponent(token)}`, {
    credentials: 'omit',
    cache: 'no-store',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok)
    throw new Error(data?.error?.message || 'This link is not valid.')
  return data.item
}

export function FeedbackTicketLink({ token }) {
  const [state, setState] = useState({ item: null, error: null })
  const refresh = useCallback(
    () =>
      load(token)
        .then((item) => setState({ item, error: null }))
        .catch((error) => setState({ item: null, error: error.message })),
    [token],
  )
  useEffect(() => {
    refresh()
  }, [refresh])

  const send = async (body) => {
    await apiPost(`/feedback/t/${encodeURIComponent(token)}/messages`, {
      body,
    })
    await refresh()
  }

  return (
    <main className="fbLinkPage" id="main-content">
      <div className="fbLinkShell">
        <a className="fbLinkBrand" href="/about">
          <span className="themedLogo">
            <ThemedLogo
              src="/brand/youngo-logo.png"
              darkSrc="/brand/youngo-logo-dark.png"
              height="28"
            />
          </span>
          <span>YOUNGO Hub</span>
        </a>
        <h1 className="pageTitle">Your feedback</h1>
        <p className="metaMuted">
          This page is private to the link in your email. Do not share it.
        </p>
        {state.error && (
          <div className="card cardTight" role="alert">
            <p>{state.error}</p>
            <p className="metaMuted">
              You can still send new feedback from any page of the{' '}
              <a href="/about">YOUNGO site</a>.
            </p>
          </div>
        )}
        {!state.item && !state.error && (
          <p className="meta" role="status">
            Loading…
          </p>
        )}
        {state.item && <ReporterTicket ticket={state.item} onSend={send} />}
      </div>
    </main>
  )
}
