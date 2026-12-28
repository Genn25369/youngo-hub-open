import { useId } from 'react'
import { TbExternalLink as ExternalLink } from 'react-icons/tb'
import {
  PRIVACY_VERSION,
  CONSENT_STATEMENT,
  CONSENT_SUMMARY,
  PRIVACY_META,
} from '../../../shared/privacyNotice.js'
import { FieldError } from '../FormControls.jsx'
import { fieldClass, checkClass } from './helpers.js'

export function RegistrationSelect({
  label,
  options,
  value,
  onChange,
  error,
  placeholder,
  className = '',
}) {
  const fieldId = useId()
  const errorId = `${fieldId}-error`
  return (
    <label className={`${fieldClass(error)} ${className}`.trim()}>
      <span id={fieldId}>{label} *</span>
      <select
        className="input"
        required
        aria-labelledby={fieldId}
        aria-invalid={!!error}
        aria-describedby={error ? errorId : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="" disabled>
          {placeholder}
        </option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FieldError msg={error} id={errorId} />
    </label>
  )
}

export const SHORT_BIO_MAX = 280

export function ShortBioSection({ value, onChange, error }) {
  const length = String(value || '').length
  return (
    <section className="card authSection">
      <h2 className="authSectionTitle">Short bio</h2>
      <p className="meta">
        Optional. A few lines about you or your organisation, shown on your
        profile. You can change it later.
      </p>
      <label className={fieldClass(error)}>
        <span className="srOnly">Short bio</span>
        <textarea
          className="input textarea"
          name="bio"
          rows={3}
          maxLength={SHORT_BIO_MAX}
          value={value || ''}
          onChange={onChange}
          placeholder="Who you are and what you work on"
          aria-invalid={Boolean(error)}
        />
        <span className="meta">
          {length}/{SHORT_BIO_MAX}
        </span>
        <FieldError msg={error} />
      </label>
    </section>
  )
}

export function PhoneField({
  label,
  value,
  onValueChange,
  onLoad,
  error,
  required = false,
}) {
  return (
    <label className={fieldClass(error)}>
      <span>
        {label}
        {required ? ' *' : ''}
      </span>
      <input
        className="input"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="+123 456 7890"
        value={value || '+ '}
        onFocus={(event) => {
          onLoad?.()
          const input = event.currentTarget
          if (input.selectionStart <= 1) {
            requestAnimationFrame(() => {
              input.setSelectionRange(2, 2)
            })
          }
        }}
        onKeyDown={(event) => {
          const input = event.currentTarget
          if (
            (event.key === 'Backspace' &&
              input.selectionStart <= 2 &&
              input.selectionEnd <= 2) ||
            (event.key === 'Delete' &&
              input.selectionStart === 0 &&
              input.selectionEnd <= 2)
          ) {
            event.preventDefault()
          }
        }}
        onChange={onValueChange}
        aria-invalid={!!error}
      />
      <FieldError msg={error} />
    </label>
  )
}

/** Policy link that does not change the surrounding checkbox. */
export function PolicyLink({ href, children }) {
  if (!href) return <span>{children}</span>
  return (
    <a
      href={href}
      className="policyInlineLink"
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
    >
      {children}
      <ExternalLink
        size={12}
        strokeWidth={1.75}
        aria-hidden
        className="policyInlineIcon"
      />
    </a>
  )
}

/**
 * Privacy consent is separate from agreeing to follow YOUNGO policies. The
 * summary remains visible without opening the full notice.
 */
export function PrivacyConsentSection({ checked, onChange, error, isOrg }) {
  return (
    <section className="card authSection">
      <h2 className="authSectionTitle">Your data and your consent *</h2>
      <p className="meta">
        {isOrg
          ? 'Before the organisation registers, please read how the YOUNGO Hub handles the contact details on this form.'
          : 'We use the information on this form to create and manage your Hub account. The Membership Policy covers participation in YOUNGO; the Privacy Notice covers how this information is used and protected.'}
      </p>
      <ul className="authBullet meta">
        {CONSENT_SUMMARY.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
      <p className="metaMuted">
        <PolicyLink href="/privacy">
          Read the full YOUNGO Hub Privacy Notice (version {PRIVACY_VERSION})
        </PolicyLink>
      </p>
      <label className={checkClass(error)}>
        <input type="checkbox" checked={checked} onChange={onChange} />
        <span>{CONSENT_STATEMENT} *</span>
      </label>
      <FieldError msg={error} />
      <p className="metaMuted">
        You can withdraw this consent at any time by emailing{' '}
        <a
          className="mandateExtLink"
          href={`mailto:${PRIVACY_META.contactEmail}`}
        >
          {PRIVACY_META.contactEmail}
        </a>
        . Withdrawing closes the Hub account; it does not by itself end YOUNGO
        membership.
      </p>
    </section>
  )
}

export function FormAlert({ children }) {
  if (!children) return null
  return (
    <div className="formAlert" role="alert">
      {children}
    </div>
  )
}
