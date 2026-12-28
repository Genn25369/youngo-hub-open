import { useId } from 'react'
import { TbArrowLeft as ArrowLeft } from 'react-icons/tb'
import { Button } from '../ui.jsx'
import { FieldError } from '../FormControls.jsx'
import { fieldClass } from './helpers.js'
import { FormAlert } from './shared.jsx'

export function ForgotPasswordForm({
  login,
  fields,
  error,
  forgotMsg,
  status,
  setLog,
  onSubmit,
  onBack,
  className = 'authForm card',
  hideOperatorNote = false,
  primaryFirst = false,
}) {
  const fieldId = useId()
  const backAction = (
    <Button type="button" variant="secondary" onClick={onBack}>
      <ArrowLeft size={18} strokeWidth={2} aria-hidden />
      Back to sign in
    </Button>
  )
  const submitAction = (
    <Button
      type="submit"
      variant="primary"
      glow
      disabled={status === 'submitting'}
    >
      {status === 'submitting' ? 'Sending…' : 'Send reset link'}
    </Button>
  )
  return (
    <form
      className={className}
      onSubmit={onSubmit}
      aria-busy={status === 'submitting'}
      noValidate
    >
      <FormAlert>{error}</FormAlert>
      <label className={fieldClass(fields.email)}>
        <span id={`${fieldId}-email-label`}>Email *</span>
        <input
          className="input"
          type="email"
          autoComplete="email"
          required
          value={login.email}
          onChange={setLog('email')}
          aria-invalid={!!fields.email}
          aria-labelledby={`${fieldId}-email-label`}
          aria-describedby={fields.email ? `${fieldId}-email-error` : undefined}
        />
        <FieldError msg={fields.email} id={`${fieldId}-email-error`} />
      </label>
      <input
        className="hp"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        aria-label="Leave this field empty"
        value={login.website}
        onChange={setLog('website')}
      />
      {forgotMsg && (
        <p className="meta" style={{ color: 'var(--accent)' }} role="status">
          {forgotMsg}
        </p>
      )}
      {hideOperatorNote ? null : (
        <p className="metaMuted">
          Until email delivery is connected, reset links appear in Railway
          deploy/runtime logs for operators. Admins can also issue links from
          Admin.
        </p>
      )}
      <div className="detailActions">
        {primaryFirst ? submitAction : backAction}
        {primaryFirst ? backAction : submitAction}
      </div>
    </form>
  )
}
