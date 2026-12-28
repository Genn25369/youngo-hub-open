import { useId } from 'react'
import { FieldError } from '../../components/FormControls.jsx'
import { fmtDual } from '../../lib/time.js'

/**
 * Labelled form control for the content editor. The hint and error sit beside
 * the label rather than inside it, so they do not become part of the control's
 * name; they are tied to it with aria-describedby and the control is marked
 * invalid while it has an error.
 */
export function ContentField({
  label,
  error,
  hint,
  as: Control = 'input',
  ...controlProps
}) {
  const id = useId()
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const describedBy =
    [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <Control
        id={id}
        className={Control === 'textarea' ? 'input textarea' : 'input'}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...controlProps}
      />
      {hint && (
        <small id={hintId} className="metaMuted">
          {hint}
        </small>
      )}
      <FieldError msg={error} id={errorId} />
    </div>
  )
}

/** Echo a local date-time field in UTC as well, so editors see both. */
export function utcEcho(localValue) {
  if (!localValue) return undefined
  const date = new Date(localValue)
  if (Number.isNaN(date.getTime())) return undefined
  return `Shown as ${fmtDual(date.toISOString())}`
}
