import { useEffect, useMemo, useRef, useState } from 'react'
import {
  TbCheck as Check,
  TbKey as KeyRound,
  TbUserPlus as UserPlus,
} from 'react-icons/tb'
import { apiPost } from '../lib/api.js'
import { rememberedCohort } from '../pages/MandateJoin.jsx'
import { cohortBySlug } from '../../shared/mandateJoin.js'
import { setSession } from '../lib/session.js'
import { consultationEntry } from '../../shared/youngo2027.js'
import { POLICY_VERSION } from '../content/membershipPolicy.js'
import { PRIVACY_VERSION } from '../../shared/privacyNotice.js'
import { wordCount } from '../../shared/registration.js'
import { retryClockLabel, retryCountdown } from '../../shared/retryAfter.js'
import { A, Button } from './ui.jsx'
import { Brand } from './Brand.jsx'
import { FieldError } from './FormControls.jsx'
import {
  ageFromDob,
  initialRegistrationForm,
  loadPhoneSupport,
  phoneInputValue,
  scrollToFirstError,
} from './auth/helpers.js'
import { FormAlert, PrivacyConsentSection } from './auth/shared.jsx'
import { ForgotPasswordForm } from './auth/ForgotPasswordForm.jsx'
import { SignInForm } from './auth/SignInForm.jsx'
import { RegisterIndividualForm } from './auth/RegisterIndividualForm.jsx'
import { RegisterOrgForm } from './auth/RegisterOrgForm.jsx'

/**
 * Sign-in and registration for individuals and organisations.
 */
export function AuthGate({
  onAuthenticated,
  initialMode = 'register',
  consultation,
}) {
  const [mode, setMode] = useState(initialMode)
  const [login, setLogin] = useState({ email: '', password: '', website: '' })
  const [form, setForm] = useState(initialRegistrationForm)
  const [fields, setFields] = useState({})
  const [error, setError] = useState(null)
  const [status, setStatus] = useState('idle')
  const [forgotMsg, setForgotMsg] = useState(null)
  const [guardianMessage, setGuardianMessage] = useState(null)
  // When the server rate-limits signup (429), the moment a retry is allowed.
  // Kept in memory only; nothing about the attempt is stored in the browser.
  const [retryAt, setRetryAt] = useState(null)
  const [clock, setClock] = useState(() => Date.now())
  // A synchronous guard: React state updates are async, so a fast double
  // click or Enter+click could otherwise send two signup requests.
  const submittingRef = useRef(false)
  const titleRef = useRef(null)
  const compact = mode === 'signin' || mode === 'forgot'

  useEffect(() => {
    if (!retryAt) return undefined
    const id = setInterval(() => {
      const now = Date.now()
      setClock(now)
      if (now >= retryAt) clearInterval(id)
    }, 1000)
    return () => clearInterval(id)
  }, [retryAt])
  const retryWait = retryAt ? retryCountdown(retryAt, clock) : null

  // Arriving from the policy step: put focus on the page heading so keyboard
  // and screen-reader users know where they are (focus stays visible).
  useEffect(() => {
    const active =
      typeof document === 'undefined' ? null : document.activeElement
    if (!active || active === document.body) titleRef.current?.focus()
  }, [])

  const age = useMemo(() => ageFromDob(form.dateOfBirth), [form.dateOfBirth])
  const under18 = form.ageBand === 'under_18' || (age !== null && age < 18)
  const isOrg = form.entityType === 'organization'
  const admitted = form.isUnfcccAdmitted === 'yes'
  const nonAdmitted = form.isUnfcccAdmitted === 'no'
  const missionWords = wordCount(form.orgMission)

  const clearFieldError = (key) => {
    setFields((previous) => {
      if (!previous[key]) return previous
      const next = { ...previous }
      delete next[key]
      return next
    })
    if (error) setError(null)
  }

  const setChoice =
    (key, errorKey = key) =>
    (value) => {
      setForm((current) => ({
        ...current,
        [key]: value,
        // A dependent answer must not survive a change to its parent.
        ...(key === 'gender' && value !== 'Other' ? { genderOther: '' } : {}),
      }))
      if (key === 'ageBand' || key === 'dateOfBirth') setGuardianMessage(null)
      if (key === 'gender' && value !== 'Other') clearFieldError('genderOther')
      clearFieldError(errorKey)
    }

  const setReg = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value
    setForm((f) => ({ ...f, [k]: v }))
    setFields((prev) => {
      if (
        !prev[k] &&
        !(k === 'password' && prev.passwordConfirm) &&
        !(k === 'passwordConfirm' && prev.passwordConfirm)
      ) {
        return prev
      }
      const next = { ...prev }
      delete next[k]
      if (k === 'password' || k === 'passwordConfirm')
        delete next.passwordConfirm
      return next
    })
    if (error) setError(null)
  }

  const setPhone = (phoneKey, countryKey) => (event) => {
    const rawValue = phoneInputValue(event.target.value)
    setForm((current) => ({ ...current, [phoneKey]: rawValue }))
    clearFieldError(phoneKey)

    void loadPhoneSupport()
      .then(({ formatPhoneWhileTyping }) => {
        setForm((current) => ({
          ...current,
          [phoneKey]: formatPhoneWhileTyping(
            current[phoneKey],
            current[countryKey],
          ),
        }))
      })
      // Formatting is cosmetic; submit retries the load and explains a failure.
      .catch(() => {})
  }

  const setLog = (k) => (e) => {
    setLogin((f) => ({ ...f, [k]: e.target.value }))
    setFields((prev) => {
      if (!prev[k]) return prev
      const next = { ...prev }
      delete next[k]
      return next
    })
    if (error) setError(null)
  }

  const applyErrors = (err) => {
    setStatus('idle')
    setFields(err.fields || {})
    setError(err.message || 'Please fix the highlighted fields.')
    scrollToFirstError()
  }

  // Organisation path: changing the admitted answer swaps which follow-up
  // questions apply, so explicitly clear the follow-up that no longer does.
  const setAdmitted = (value) => {
    setForm((current) =>
      current.isUnfcccAdmitted === value
        ? current
        : { ...current, isUnfcccAdmitted: value, youthAffiliation: '' },
    )
    clearFieldError('isUnfcccAdmitted')
    clearFieldError('youthAffiliation')
  }

  const setEntityType = (value) => {
    setForm((current) => ({ ...current, entityType: value }))
    setFields({})
    setError(null)
  }

  const toggleMinority = (label) => {
    setForm((f) => {
      const has = f.minorityGroups.includes(label)
      return {
        ...f,
        minorityGroups: has
          ? f.minorityGroups.filter((x) => x !== label)
          : [...f.minorityGroups, label],
      }
    })
  }

  const setMinorityIdentity = (value) => {
    setForm((current) => ({
      ...current,
      minorityIdentity: value,
      ...(value === 'no' ? { minorityGroups: [], minorityOther: '' } : {}),
    }))
    setFields((current) => {
      const next = { ...current }
      delete next.minorityIdentity
      if (value === 'no') {
        delete next.minorityGroups
        delete next.minorityOther
      }
      return next
    })
  }

  // A 2xx without an account means the request was classified as automated and
  // nothing was created. Surfacing it beats pretending to sign the person in
  // and dropping them back at the start with no idea what went wrong.
  const finishAuth = (data) => {
    if (!data?.account) {
      setStatus('idle')
      setError(
        'We could not complete that submission. Please reload the page and try again, or contact support if it keeps happening.',
      )
      return
    }
    setSession({ account: data.account })
    onAuthenticated(data.account)
  }

  const submitLogin = async (e) => {
    e.preventDefault()
    setStatus('submitting')
    setError(null)
    setFields({})
    let signedIn = false
    try {
      const data = await apiPost('/auth/login', login)
      finishAuth(data)
      signedIn = Boolean(data?.account)
    } catch (err) {
      applyErrors(err)
    } finally {
      if (!signedIn) setStatus('idle')
    }
  }

  const submitForgot = async (e) => {
    e.preventDefault()
    setStatus('submitting')
    setError(null)
    setFields({})
    setForgotMsg(null)
    try {
      const data = await apiPost('/auth/forgot-password', {
        email: login.email,
        website: login.website,
      })
      setStatus('idle')
      setForgotMsg(
        data.message || 'If an account exists, a reset link was issued.',
      )
    } catch (err) {
      applyErrors(err)
    }
  }

  const submitRegister = async (e) => {
    e.preventDefault()
    if (!isOrg && under18) return
    // Never send a second request while one is in flight or while the server
    // has asked us to wait. Nothing is ever resubmitted automatically.
    if (submittingRef.current) return
    if (retryAt && Date.now() < retryAt) return
    submittingRef.current = true
    setStatus('submitting')
    setError(null)
    setFields({})

    // Report password errors before sending the form.
    const local = {}
    if (
      form.password &&
      form.passwordConfirm &&
      form.password !== form.passwordConfirm
    ) {
      local.passwordConfirm = 'Passwords do not match.'
    }
    if (form.password && form.password.length < 10) {
      local.password = 'Password must be at least 10 characters.'
    }
    if (Object.keys(local).length) {
      submittingRef.current = false
      setStatus('idle')
      setFields(local)
      setError('Please fix the highlighted fields.')
      scrollToFirstError()
      return
    }

    let signedIn = false
    try {
      let phoneSupport
      try {
        phoneSupport = await loadPhoneSupport()
      } catch {
        // A lazily loaded part of the form failed (offline, or the site was
        // updated while this page was open). Nothing was sent; keep answers.
        throw Object.assign(
          new Error(
            'Part of the signup form did not load, so nothing was sent. Your answers are still here. Check your connection and press Submit again.',
          ),
          { code: 'client_load_failed' },
        )
      }
      const { normalizePhone } = phoneSupport
      const payload = {
        ...form,
        phone: normalizePhone(form.phone, form.phoneCountry),
        dcpPhone: normalizePhone(form.dcpPhone, form.dcpPhoneCountry),
        ycpPhone: normalizePhone(form.ycpPhone, form.ycpPhoneCountry),
        mandateCohort:
          new URLSearchParams(window.location.search).get('mandate') ||
          rememberedCohort(),
        membershipPolicyVersion: POLICY_VERSION,
        privacyNoticeVersion: PRIVACY_VERSION,
        memberOfAccreditedNgo:
          form.memberOfAccreditedNgo === 'yes'
            ? true
            : form.memberOfAccreditedNgo === 'no'
              ? false
              : form.memberOfAccreditedNgo,
        isUnfcccAdmitted:
          form.isUnfcccAdmitted === 'yes'
            ? true
            : form.isUnfcccAdmitted === 'no'
              ? false
              : form.isUnfcccAdmitted,
      }
      const data = await apiPost('/auth/register', payload)
      finishAuth(data)
      signedIn = Boolean(data?.account)
    } catch (err) {
      if (err?.status === 429) {
        // Keep every answer in the form. Show when to retry if the server
        // said; the submit button stays unavailable until then.
        const wait = Number.isFinite(err.retryAfter) ? err.retryAfter : null
        const at = wait ? Date.now() + wait * 1000 : null
        setRetryAt(at)
        setClock(Date.now())
        applyErrors({
          message: at
            ? `Too many signup attempts from this connection. Your answers are kept. You can submit again at ${retryClockLabel(at)}.`
            : 'Too many signup attempts from this connection. Your answers are kept. Please wait a few minutes, then press Submit again.',
        })
      } else applyErrors(err)
    } finally {
      submittingRef.current = false
      // AuthGate unmounts on success; only clear the stuck button on failure.
      if (!signedIn) setStatus('idle')
    }
  }

  const submitGuardian = async () => {
    setStatus('submitting')
    setError(null)
    setFields({})
    setGuardianMessage(null)
    try {
      const data = await apiPost('/auth/guardian-enquiry', {
        guardianName: form.guardianName,
        guardianEmail: form.guardianEmail,
        relationship: form.guardianRelationship,
        guardianAuthority: form.guardianAuthority === true,
      })
      setStatus('idle')
      setGuardianMessage(
        data.message ||
          'Request received. No Hub account was created, and no application for a person under 18 was saved.',
      )
    } catch (err) {
      applyErrors(err)
    }
  }

  // Why the submit button is unavailable, shown next to it (null = enabled).
  const submitBlocked =
    status === 'submitting'
      ? 'Sending your application…'
      : retryWait
        ? `The server asked us to wait. Submit becomes available again in ${retryWait}.`
        : !isOrg && form.ageBand === '35_plus'
          ? 'Individual membership is for people under 35, so this application cannot be submitted.'
          : isOrg && !form.isUnfcccAdmitted
            ? 'Answer whether the organisation is a UNFCCC-admitted observer NGO to continue.'
            : null

  return (
    <main
      className={`mandateGate${compact ? ' authGateCompact' : ''}`}
      aria-labelledby="auth-title"
    >
      <div className="mandateShell authShell">
        <header className="mandateHeader">
          <div className="gateBrand">
            <A href="/" aria-label="YOUNGO Hub home">
              <Brand plain={compact} />
            </A>
          </div>
          <div className="authHeading">
            <div className="authHeadingCopy">
              {mode === 'register' && (
                <p className="metaMuted" style={{ marginBottom: 4 }}>
                  Step 2 of 2 · Membership policy accepted
                </p>
              )}
              <h1 id="auth-title" ref={titleRef} tabIndex={-1}>
                {mode === 'register'
                  ? 'Join YOUNGO Hub'
                  : mode === 'forgot'
                    ? 'Reset password'
                    : 'Sign in to YOUNGO Hub'}
              </h1>
              <p className="meta authWelcome">
                {mode === 'register'
                  ? !isOrg && under18
                    ? 'Under-18 membership is started by a parent or legal guardian. The normal application does not continue.'
                    : 'Create an individual or organisation account.'
                  : mode === 'forgot'
                    ? 'Enter your account email to request a password reset link.'
                    : 'Welcome back. Use the email you registered with.'}
              </p>
              {!compact && (
                <p className="authAboutRow">
                  <A href="/about" className="authAboutLink">
                    New to YOUNGO? Read what the constituency is and how to join
                  </A>
                </p>
              )}
            </div>
          </div>
          {mode === 'register' && (
            <nav className="authTabs" aria-label="Account access">
              <A
                href={consultationEntry('/join', consultation)}
                aria-current={mode === 'register' ? 'page' : undefined}
                className={`authTab ${mode === 'register' ? 'active' : ''}`}
              >
                <UserPlus size={18} strokeWidth={1.75} aria-hidden />
                Join the YOUNGO Hub
              </A>
              <A
                href={consultationEntry('/signin', consultation)}
                aria-current={mode === 'signin' ? 'page' : undefined}
                className={`authTab ${mode === 'signin' ? 'active' : ''}`}
              >
                <KeyRound size={18} strokeWidth={1.75} aria-hidden />
                Sign in
              </A>
            </nav>
          )}
        </header>

        <div className="mandateBody authBody">
          {mode === 'forgot' ? (
            <ForgotPasswordForm
              className="authForm authCompactForm"
              hideOperatorNote
              primaryFirst
              login={login}
              fields={fields}
              error={error}
              forgotMsg={forgotMsg}
              status={status}
              setLog={setLog}
              onSubmit={submitForgot}
              onBack={() => {
                setMode('signin')
                setForgotMsg(null)
                setError(null)
                setFields({})
              }}
            />
          ) : mode === 'signin' ? (
            <SignInForm
              className="authForm authCompactForm"
              login={login}
              fields={fields}
              error={error}
              status={status}
              setLog={setLog}
              onSubmit={submitLogin}
              onForgot={() => {
                setMode('forgot')
                setError(null)
                setFields({})
              }}
            />
          ) : (
            <form className="authForm" onSubmit={submitRegister} noValidate>
              <FormAlert>{error}</FormAlert>
              <section className="card authSection">
                <h2 className="authSectionTitle">Who is registering? *</h2>
                <div className="authChoiceGrid">
                  <label
                    className={`authChoice ${form.entityType === 'individual' ? 'active' : ''}`}
                  >
                    <input
                      type="radio"
                      name="entity"
                      checked={form.entityType === 'individual'}
                      onChange={() => setEntityType('individual')}
                    />
                    <strong>Individual</strong>
                    <span className="meta">
                      Child or young person joining YOUNGO personally.
                    </span>
                  </label>
                  <label
                    className={`authChoice ${form.entityType === 'organization' ? 'active' : ''}`}
                  >
                    <input
                      type="radio"
                      name="entity"
                      checked={form.entityType === 'organization'}
                      onChange={() => setEntityType('organization')}
                    />
                    <strong>Organisation / NGO</strong>
                    <span className="meta">
                      Child- or youth-led NGO, movement, group, or network.
                    </span>
                  </label>
                </div>
                <FieldError msg={fields.entityType} />
              </section>

              {isOrg ? (
                <RegisterOrgForm
                  form={form}
                  fields={fields}
                  admitted={admitted}
                  nonAdmitted={nonAdmitted}
                  missionWords={missionWords}
                  setForm={setForm}
                  setReg={setReg}
                  setChoice={setChoice}
                  setPhone={setPhone}
                  setAdmitted={setAdmitted}
                />
              ) : (
                <RegisterIndividualForm
                  form={form}
                  fields={fields}
                  forMandate={Boolean(
                    cohortBySlug(
                      new URLSearchParams(window.location.search).get(
                        'mandate',
                      ) || rememberedCohort(),
                    ),
                  )}
                  under18={under18}
                  setForm={setForm}
                  setReg={setReg}
                  setChoice={setChoice}
                  setPhone={setPhone}
                  setMinorityIdentity={setMinorityIdentity}
                  toggleMinority={toggleMinority}
                  onSubmitGuardian={submitGuardian}
                  guardianStatus={status}
                  guardianMessage={guardianMessage}
                />
              )}

              {!(!isOrg && under18) && (
                <PrivacyConsentSection
                  checked={form.privacyConsent}
                  onChange={setReg('privacyConsent')}
                  error={fields.privacyConsent}
                  isOrg={isOrg}
                />
              )}

              {/* The hidden honeypot input that used to sit here was filled by
                  browser autofill and password managers, which silently voided
                  real registrations. Browsers cannot fill a field that is not
                  in the document, so the trap now lives only on the server —
                  scripted posts that blindly include `hpWebsite` are still
                  rejected there. */}

              {error && <FormAlert>{error}</FormAlert>}

              {!(!isOrg && under18) && (
                <div className="authSubmitBar card cardTight">
                  <p className="metaMuted authSubmitCopy">
                    {isOrg
                      ? 'Creates a hub account for the contact on this form.'
                      : 'Creates your YOUNGO Hub account.'}
                  </p>
                  <Button
                    type="submit"
                    variant="primary"
                    glow
                    disabled={Boolean(submitBlocked)}
                    aria-describedby={
                      submitBlocked ? 'auth-submit-reason' : undefined
                    }
                  >
                    <Check size={18} strokeWidth={1.75} aria-hidden />
                    {status === 'submitting'
                      ? 'Submitting…'
                      : retryWait
                        ? `Try again in ${retryWait}`
                        : 'Submit & open hub'}
                  </Button>
                  {submitBlocked && (
                    <p
                      id="auth-submit-reason"
                      className="metaMuted authSubmitReason"
                      aria-live="polite"
                    >
                      {submitBlocked}
                    </p>
                  )}
                </div>
              )}
            </form>
          )}
        </div>
        {compact && (
          <footer className="authCompactFooter">
            <p className="authJoinPrompt">
              New here?{' '}
              <A href={consultationEntry('/join', consultation)}>
                Join the YOUNGO Hub
              </A>
            </p>
            <A href="/about" className="authLearnLink">
              Learn about the constituency
            </A>
          </footer>
        )}
      </div>
    </main>
  )
}
