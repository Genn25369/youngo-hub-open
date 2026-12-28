import { TbCheck as Check } from 'react-icons/tb'
import {
  GUARDIAN_CONSENT_STATEMENT,
  GUARDIAN_FIELDS,
  GUARDIAN_RELATIONSHIPS,
} from '../../../shared/guardianEnquiry.js'
import { Button } from '../ui.jsx'
import { DatePicker, FieldError } from '../FormControls.jsx'

export function GuardianPathway({
  form,
  fields,
  status,
  message,
  setReg,
  setChoice,
  onSubmit,
}) {
  if (message) {
    return (
      <section className="card authSection" role="status">
        <h2 className="authSectionTitle">Request received</h2>
        <p className="meta">{message}</p>
      </section>
    )
  }

  const dobStopped = form.ageBand !== 'under_18' && Boolean(form.dateOfBirth)

  return (
    <section className="card authSection">
      <h2 className="authSectionTitle">Parent or legal guardian</h2>
      <p>
        This application stops here. YOUNGO Hub does not take the normal
        membership application when someone says they are under 18.
      </p>
      <p className="meta">
        Choosing Under 18 does not save a name, email, phone number, date of
        birth, or any other application answer. Nothing is stored until a parent
        or legal guardian sends the request below.
      </p>
      {dobStopped && (
        <>
          <p className="meta">
            The date of birth on this page is under 18, so the application has
            stopped. It has not been saved. Correct it here if that was a
            mistake.
          </p>
          <DatePicker
            label="Date of birth"
            value={form.dateOfBirth}
            onChange={setChoice('dateOfBirth')}
            error={fields.dateOfBirth}
          />
        </>
      )}

      <h3 className="authSectionTitle">What this request stores</h3>
      <ul className="authBullet meta">
        {GUARDIAN_FIELDS.map((item) => (
          <li key={item.id}>
            <strong>{item.label}.</strong> {item.why}
          </li>
        ))}
      </ul>
      <p className="meta">
        The Membership Team can see an open request. Other members cannot,
        working-group contact points cannot, and Hub search cannot return it.
      </p>
      <p className="meta">
        It is deleted when the Membership Team closes it, or 12 months after it
        was sent if it is still open.
      </p>
      <p className="meta">
        A guardian can also email{' '}
        <a
          className="mandateExtLink"
          href="mailto:membership@youngoclimate.org"
        >
          membership@youngoclimate.org
        </a>{' '}
        instead of using this form.
      </p>

      <div className="formRow">
        <label className="field">
          <span>Guardian name *</span>
          <input
            className="input"
            autoComplete="name"
            value={form.guardianName}
            onChange={setReg('guardianName')}
            aria-invalid={!!fields.guardianName}
          />
          <FieldError msg={fields.guardianName} />
        </label>
        <label className="field">
          <span>Guardian email *</span>
          <input
            className="input"
            type="email"
            autoComplete="email"
            value={form.guardianEmail}
            onChange={setReg('guardianEmail')}
            aria-invalid={!!fields.guardianEmail}
          />
          <FieldError msg={fields.guardianEmail} />
        </label>
      </div>
      <p className="meta">I am the *</p>
      <div className="authChoiceGrid">
        {GUARDIAN_RELATIONSHIPS.map((opt) => (
          <label
            key={opt.value}
            className={`authChoice ${form.guardianRelationship === opt.value ? 'active' : ''}`}
          >
            <input
              type="radio"
              name="guardianRelationship"
              checked={form.guardianRelationship === opt.value}
              onChange={() =>
                setChoice('guardianRelationship', 'relationship')(opt.value)
              }
            />
            <strong>{opt.label}</strong>
          </label>
        ))}
      </div>
      <FieldError msg={fields.relationship} />
      <label className="authCheck">
        <input
          type="checkbox"
          checked={form.guardianAuthority}
          onChange={setReg('guardianAuthority')}
        />
        <span>{GUARDIAN_CONSENT_STATEMENT}</span>
      </label>
      <FieldError msg={fields.guardianAuthority} />
      <div className="authSubmitBar">
        <Button
          type="button"
          variant="primary"
          glow
          disabled={status === 'submitting'}
          onClick={onSubmit}
        >
          <Check size={18} strokeWidth={1.75} aria-hidden />
          {status === 'submitting' ? 'Sending…' : 'Send guardian request'}
        </Button>
      </div>
    </section>
  )
}
