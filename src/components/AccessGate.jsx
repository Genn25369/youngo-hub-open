import { useCallback, useEffect, useRef, useState } from 'react'
import { MembershipMandateGate } from './MembershipMandateGate.jsx'
import { AuthGate } from './AuthGate.jsx'
import { ResetPassword } from '../pages/ResetPassword.jsx'
import { ChangePasswordGate } from './ChangePasswordGate.jsx'
import { Privacy } from '../pages/Privacy.jsx'
import { PublicSite } from '../pages/site/PublicSite.jsx'
import { FeedbackTicketLink } from '../pages/FeedbackTicketLink.jsx'
import { PlatformLanding } from '../pages/PlatformLanding.jsx'
import { PlatformLandingV2 } from '../pages/PlatformLandingV2.jsx'
import { hasAcknowledgedMembershipPolicy } from '../lib/membershipGate.js'
import { apiGet } from '../lib/api.js'
import {
  clearSession,
  getCachedAccount,
  hasCachedSession,
  setSession,
  subscribeSessionChanges,
} from '../lib/session.js'
import { navigate, replace, usePath } from '../lib/router.js'
import { cohortBySlug, mandateSlugFromPath } from '../../shared/mandateJoin.js'
import {
  MandateJoinLanding,
  rememberedCohort,
  rememberCohort,
} from '../pages/MandateJoin.jsx'
import { StocktakeIntro } from '../pages/Stocktake2026.jsx'
import { ConsultationDraftProvider } from '../features/youngo2027/Drafts.jsx'
import { MandateRegister } from './MandateRegister.jsx'

/**
 * Controls access before the main application loads. Signed-out visitors land
 * on a member desk where they can sign in. New members still accept the
 * membership policy before registering. App.jsx handles course-verification
 * and role-specific routes.
 */
export function AccessGate({ children }) {
  const path = usePath()
  // /2027 was removed: never send people back to a consultation destination.
  const consultation = null
  const [ready, setReady] = useState(false)
  const [policyOk, setPolicyOk] = useState(false)
  const [account, setAccount] = useState(null)
  const [offline, setOffline] = useState(false)
  const sessionGeneration = useRef(0)

  const handleAuthenticated = useCallback(
    (acc) => {
      sessionGeneration.current += 1
      setAccount(acc)
      if (consultation) {
        replace(consultation)
        return
      }
      const next = new URLSearchParams(window.location.search).get('next')
      if (next === '/2026') {
        navigate('/2026')
        return
      }
      if (rememberedCohort()) {
        navigate('/mandate')
        return
      }
      if (
        path === '/join' ||
        path === '/signin' ||
        path === '/landingV2' ||
        path.startsWith('/landingV2/')
      ) {
        navigate('/')
      }
    },
    [consultation, path],
  )

  const refreshSession = useCallback(async (isAlive = () => true) => {
    const generation = sessionGeneration.current
    try {
      const data = await apiGet('/auth/me')
      if (!isAlive() || generation !== sessionGeneration.current) return
      setAccount(data.account)
      setSession({ account: data.account })
      setOffline(false)
    } catch (error) {
      if (!isAlive() || generation !== sessionGeneration.current) return
      // Offline or the server cannot be reached: the service worker answers
      // with 503 and code "offline", and a failed fetch has no status. Keep
      // the cached profile so a signed-in member sees the app (read-only,
      // with an offline note) instead of the sign-in screen.
      const unreachable =
        !error?.status || error.status >= 500 || error?.code === 'offline'
      const cached = getCachedAccount()
      if (unreachable && cached) {
        setAccount(cached)
        setOffline(true)
        return
      }
      clearSession()
      setAccount(null)
    }
  }, [])

  useEffect(() => {
    const fromQuery = new URLSearchParams(window.location.search).get('mandate')
    const slug = cohortBySlug(fromQuery) ? fromQuery : mandateSlugFromPath(path)
    if (cohortBySlug(slug)) rememberCohort(slug)
    if (account && (path === '/join' || path === '/signin')) {
      if (consultation) replace(consultation)
      else if (rememberedCohort()) navigate('/mandate')
    }
  }, [path, account, consultation])

  useEffect(() => {
    let alive = true
    ;(async () => {
      const policy = hasAcknowledgedMembershipPolicy()
      if (!alive) return
      setPolicyOk(policy)
      // The session cookie is HttpOnly, so the client cannot inspect it — the
      // server is asked on every load. Cached profile data only pre-fills the
      // first paint; `/auth/me` confirms or clears it. Anonymous visitors see
      // the member desk immediately; a background 401 must not clear a login
      // that happens on that desk.
      if (hasCachedSession()) {
        setAccount(getCachedAccount())
        await refreshSession(() => alive)
      } else {
        // A cookie can outlive the optional local profile cache. Render the
        // public desk promptly, then restore that session from the server.
        setReady(true)
        await refreshSession(() => alive)
      }
      if (alive) setReady(true)
    })()
    return () => {
      alive = false
    }
  }, [refreshSession])

  useEffect(() => {
    if (!offline) return undefined
    const retry = () => refreshSession()
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [offline, refreshSession])

  useEffect(() => {
    let alive = true
    const unsubscribe = subscribeSessionChanges(async () => {
      const generation = ++sessionGeneration.current
      setAccount(null)
      setReady(false)
      await refreshSession(() => alive)
      if (alive && generation === sessionGeneration.current) setReady(true)
    })
    return () => {
      alive = false
      unsubscribe()
    }
  }, [refreshSession])

  function renderContent() {
    if (path.startsWith('/reset-password')) {
      return <ResetPassword />
    }

    // A signed-out reporter's emailed link to their feedback ticket.
    if (path.startsWith('/feedback/t/')) {
      return <FeedbackTicketLink token={path.slice('/feedback/t/'.length)} />
    }

    // The privacy notice must be readable before someone is asked for personal data.
    if (path.startsWith('/privacy')) {
      return <Privacy standalone />
    }

    // Public website: anyone curious about the constituency can browse it
    // before any gate — no account, policy scroll, or cookies required. All
    // data it shows comes from the public API, which redacts member-only
    // details.
    if (path.startsWith('/about')) {
      return <PublicSite />
    }

    // Constituency-facing landing preview. Public like /about so a signed-in
    // teammate can review it; the live member desk stays at /.
    if (path === '/landingV2' || path.startsWith('/landingV2/')) {
      return <PlatformLandingV2 onAuthenticated={handleAuthenticated} />
    }

    if (!ready) {
      return (
        <main className="mandateGate" aria-busy="true">
          <div
            className="mandateShell"
            style={{
              justifyContent: 'center',
              alignItems: 'center',
              padding: 24,
            }}
          >
            <p className="meta">Loading YOUNGO Hub...</p>
          </div>
        </main>
      )
    }

    // Published negotiation evidence is a public projection. It must remain
    // reachable without accepting membership terms or creating an account.
    if (!account && path.startsWith('/negotiations')) {
      return <>{typeof children === 'function' ? children(null) : children}</>
    }

    if (account?.mustChangePassword) {
      return (
        <ChangePasswordGate
          account={account}
          onChanged={(next) => {
            if (next) {
              setAccount(next)
              setSession({ account: next })
            } else {
              refreshSession()
            }
          }}
        />
      )
    }

    if (account && path.startsWith('/join/mandate/')) {
      return (
        <MandateJoinLanding
          slug={mandateSlugFromPath(path)}
          account={account}
        />
      )
    }

    const arrivalSlug =
      new URLSearchParams(
        typeof window === 'undefined' ? '' : window.location.search,
      ).get('mandate') || mandateSlugFromPath(path)
    const arrivalCohort = cohortBySlug(arrivalSlug)
    const mandateArrival = path === '/join' || path.startsWith('/join/mandate/')
    if (!account && mandateArrival && arrivalCohort) {
      return (
        <MandateRegister
          cohort={arrivalCohort}
          onAuthenticated={handleAuthenticated}
        />
      )
    }

    if (!account && path === '/2026') {
      return <StocktakeIntro />
    }

    // Signed-in members always enter the Hub. The membership policy is only a
    // gate for people who do not yet have an account.
    if (account) {
      return (
        <>
          {offline && (
            <div className="offlineNote" role="status">
              You’re offline. Showing the Hub as it was when you last opened it;
              some information may be missing until you reconnect.
            </div>
          )}
          {typeof children === 'function' ? children(account) : children}
        </>
      )
    }

    // The signed-out front door is a member desk: sign in here, or go to /join.
    if (path === '/') {
      return <PlatformLanding onAuthenticated={handleAuthenticated} />
    }

    const joining =
      path === '/join' ||
      (path.startsWith('/join/mandate/') &&
        Boolean(cohortBySlug(mandateSlugFromPath(path))))

    if (joining && !policyOk) {
      return (
        <MembershipMandateGate
          consultation={consultation}
          onComplete={() => setPolicyOk(true)}
        />
      )
    }

    const initialMode = joining ? 'register' : 'signin'
    return (
      <AuthGate
        key={initialMode}
        initialMode={initialMode}
        consultation={consultation}
        onAuthenticated={handleAuthenticated}
      />
    )
  }

  return (
    <ConsultationDraftProvider accountId={account?.id ?? null}>
      {renderContent()}
    </ConsultationDraftProvider>
  )
}
