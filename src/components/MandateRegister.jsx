import { useState } from 'react'
import { apiPost } from '../lib/api.js'
import { POLICY_VERSION } from '../content/membershipPolicy.js'
import { PRIVACY_VERSION } from '../../shared/privacyNotice.js'
import { A, Button } from './ui.jsx'
import { Brand } from './Brand.jsx'
import { DatePicker, FieldError } from './FormControls.jsx'

const RECORD_IDS = ['mandate', 'role', 'activities']

export function MandateRegister({ cohort, onAuthenticated }) {
  const prompts = cohort.tasks.filter((task) => RECORD_IDS.includes(task.id))
  const [when, setWhen] = useState('now')
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    dateOfBirth: '',
    password: '',
    passwordConfirm: '',
    mandate: '',
    role: '',
    activities: '',
    acceptMandateTerms: false,
  })
  const [fields, setFields] = useState({})
  const [error, setError] = useState('')
  const [status, setStatus] = useState('idle')

  const set = (key) => (event) => {
    const value =
      event.target.type === 'checkbox'
        ? event.target.checked
        : event.target.value
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    setStatus('submitting')
    setError('')
    setFields({})
    try {
      const data = await apiPost('/auth/register', {
        entityType: 'individual',
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        dateOfBirth: form.dateOfBirth,
        password: form.password,
        passwordConfirm: form.passwordConfirm,
        mandateCohort: cohort.slug,
        membershipPolicyVersion: POLICY_VERSION,
        privacyNoticeVersion: PRIVACY_VERSION,
        acceptMandateTerms: form.acceptMandateTerms,
        roleRecord: {
          when,
          mandate: form.mandate,
          role: form.role,
          activities: form.activities,
        },
      })
      onAuthenticated(data.account)
    } catch (err) {
      setError(err.message || 'Please check the form.')
      setFields(err.fields || {})
      setStatus('idle')
    }
  }

  return (
    <main className="mandateGate">
      <div className="mandateShell stack">
        <Brand />
        <p className="meta">Sign up for your YOUNGO role · {cohort.label}</p>
        <h1>Create your {cohort.label} account</h1>
        <p>
          This signup is for people who already hold a YOUNGO role, not the
          general membership form. Use the email address from your appointment
          message. You can describe your appointment, your title, and your work
          now, or leave those for later.
        </p>
        <form className="stack" onSubmit={submit}>
          <label className="field">
            <span>First name</span>
            <input
              className="input"
              value={form.firstName}
              onChange={set('firstName')}
              autoComplete="given-name"
            />
            <FieldError msg={fields.firstName} />
          </label>
          <label className="field">
            <span>Last name</span>
            <input
              className="input"
              value={form.lastName}
              onChange={set('lastName')}
              autoComplete="family-name"
            />
            <FieldError msg={fields.lastName} />
          </label>
          <label className="field">
            <span>Email</span>
            <input
              className="input"
              type="email"
              value={form.email}
              onChange={set('email')}
              autoComplete="email"
            />
            <FieldError msg={fields.email} />
          </label>
          <DatePicker
            label="Date of birth"
            value={form.dateOfBirth}
            onChange={(dateOfBirth) =>
              setForm((current) => ({ ...current, dateOfBirth }))
            }
            error={fields.dateOfBirth}
          />
          <label className="field">
            <span>Password</span>
            <input
              className="input"
              type="password"
              value={form.password}
              onChange={set('password')}
              autoComplete="new-password"
            />
            <FieldError msg={fields.password} />
          </label>
          <label className="field">
            <span>Confirm password</span>
            <input
              className="input"
              type="password"
              value={form.passwordConfirm}
              onChange={set('passwordConfirm')}
              autoComplete="new-password"
            />
            <FieldError msg={fields.passwordConfirm} />
          </label>

          <fieldset className="stack">
            <legend>Your appointment, title, and work</legend>
            <label className="field">
              <input
                type="radio"
                name="when"
                checked={when === 'now'}
                onChange={() => setWhen('now')}
              />{' '}
              Fill them now
            </label>
            <label className="field">
              <input
                type="radio"
                name="when"
                checked={when === 'later'}
                onChange={() => setWhen('later')}
              />{' '}
              Create the account and fill them later
            </label>
          </fieldset>

          {when === 'now' &&
            prompts.map((task) => (
              <label className="field" key={task.id}>
                <span>{task.title}</span>
                <textarea
                  className="input textarea"
                  rows="4"
                  value={form[task.id]}
                  onChange={set(task.id)}
                  placeholder={task.detail}
                />
              </label>
            ))}

          <label className="field">
            <input
              type="checkbox"
              checked={form.acceptMandateTerms}
              onChange={set('acceptMandateTerms')}
            />{' '}
            I agree to the YOUNGO Code of Conduct, Data Protection Policy,
            Principles, and Conflict of Interest Policy, and I consent to the{' '}
            <A href="/privacy">Privacy Notice</A>.
            <FieldError
              msg={fields.acceptMandateTerms || fields.privacyConsent}
            />
          </label>
          {error && <p className="meta">{error}</p>}
          <Button
            type="submit"
            variant="primary"
            disabled={status === 'submitting'}
          >
            Create account
          </Button>
        </form>
        <A href={`/signin?mandate=${cohort.slug}`}>
          I already have a Hub account
        </A>
      </div>
    </main>
  )
}
