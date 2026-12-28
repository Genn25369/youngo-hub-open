import { Button, ErrorCard } from '../../components/ui.jsx'
import { SidePanel } from '../../components/SidePanel.tsx'
import { useFocusOnOpen } from '../useFocusOnOpen.js'

const MIN_REASON = 8

export function EndMembershipPanel({
  member,
  reason,
  onReason,
  error,
  busy,
  onConfirm,
  onClose,
}) {
  const short = reason.trim().length < MIN_REASON
  // The dialog opens on its close button; the reason is the task.
  const focusRef = useFocusOnOpen()
  return (
    <SidePanel title="End membership" onClose={onClose}>
      <p>
        {member ? (
          <>
            You are ending the membership of <strong>{member.name}</strong>
            {member.email ? ` (${member.email})` : ''}.{' '}
          </>
        ) : null}
        Record the reason for ending this membership. This removes the member’s
        Hub access.
      </p>
      {error && <ErrorCard message={error} />}
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          if (!short && !busy) onConfirm()
        }}
      >
        <label className="field">
          <span>Decision and reason</span>
          <textarea
            className="input textarea"
            value={reason}
            onChange={(event) => onReason(event.target.value)}
            required
            minLength={MIN_REASON}
            aria-describedby="end-membership-hint"
            ref={focusRef}
          />
          <small id="end-membership-hint" className="metaMuted">
            At least {MIN_REASON} characters. Say what was decided and why.
          </small>
        </label>
        <Button
          type="submit"
          variant="danger"
          disabled={Boolean(busy) || short}
        >
          {busy ? 'Ending membership…' : 'Confirm end of membership'}
        </Button>
      </form>
    </SidePanel>
  )
}
