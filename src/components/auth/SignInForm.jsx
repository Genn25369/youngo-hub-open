import { useId, useState } from 'react'
import { TbEye as Eye, TbEyeOff as EyeOff } from 'react-icons/tb'
import { Button } from '../ui.jsx'
import { FieldError } from '../FormControls.jsx'
import { fieldClass } from './helpers.js'
import { FormAlert } from './shared.jsx'

export function SignInForm({
  login,
  fields,
  error,
  status,
  setLog,
  onSubmit,
  onForgot,
  className = 'authForm card',
}) {
  const fieldId = useId()
  const [revealed, setRevealed] = useState(false)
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
      <label className={fieldClass(fields.password)}>
        <span id={`${fieldId}-password-label`}>Password *</span>
        <span className="passwordField">
          <input
            className="input"
            type={revealed ? 'text' : 'password'}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            value={login.password}
            onChange={setLog('password')}
            aria-invalid={!!fields.password}
            aria-labelledby={`${fieldId}-password-label`}
            aria-describedby={
              fields.password ? `${fieldId}-password-error` : undefined
            }
          />
          <button
            type="button"
            className="passwordReveal"
            aria-label="Show password"
            aria-pressed={revealed}
            onClick={() => setRevealed((value) => !value)}
          >
            {revealed ? (
              <EyeOff size={20} strokeWidth={1.75} aria-hidden />
            ) : (
              <Eye size={20} strokeWidth={1.75} aria-hidden />
            )}
          </button>
        </span>
        <FieldError msg={fields.password} id={`${fieldId}-password-error`} />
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
      <Button
        type="submit"
        variant="primary"
        glow
        disabled={status === 'submitting'}
      >
        {status === 'submitting' ? 'Signing in…' : 'Sign in & open hub'}
      </Button>
      <button
        type="button"
        className="meta authRecoveryLink"
        onClick={onForgot}
      >
        Forgot password?
      </button>
    </form>
  )
}
