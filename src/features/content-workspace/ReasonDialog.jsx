import { useState } from 'react'
import { useFocusOnOpen } from '../useFocusOnOpen.js'
import { SidePanel } from '../../components/SidePanel.tsx'
import { Button } from '../../components/ui.jsx'

const MIN_REASON = 3
const MAX_REASON = 2000

/**
 * Asks for a written reason before a review decision or a withdrawal.
 * Replaces window.prompt, which cannot be styled, labelled or cancelled
 * predictably by assistive technology. The server rules are unchanged:
 * 3 to 2,000 characters.
 */
export function ReasonDialog({
  title,
  subject,
  question,
  submitLabel,
  danger = false,
  onSubmit,
  onClose,
}) {
  const [reason, setReason] = useState('')
  const focusRef = useFocusOnOpen()
  const trimmed = reason.trim()
  return (
    <SidePanel title={title} onClose={onClose}>
      {subject && (
        <p className="meta">
          <strong>{subject}</strong>
        </p>
      )}
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          if (trimmed.length >= MIN_REASON) onSubmit(trimmed)
        }}
      >
        <label className="field">
          <span>{question}</span>
          <textarea
            className="input textarea"
            rows={4}
            required
            minLength={MIN_REASON}
            maxLength={MAX_REASON}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            ref={focusRef}
          />
        </label>
        <div className="rowGap">
          <Button
            type="submit"
            variant={danger ? 'danger' : 'primary'}
            disabled={trimmed.length < MIN_REASON}
          >
            {submitLabel}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </SidePanel>
  )
}
