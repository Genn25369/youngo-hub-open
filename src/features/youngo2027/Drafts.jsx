import { createContext, useContext, useEffect, useState } from 'react'

const DraftContext = createContext(null)
const EMPTY_DRAFTS = {}

// Keep drafts in this tab for one account without remounting the active page
// when the session loads or the account changes.
export function ConsultationDraftProvider({ accountId, children }) {
  const [session, setSession] = useState({ accountId, drafts: EMPTY_DRAFTS })
  if (session.accountId !== accountId) {
    setSession({ accountId, drafts: EMPTY_DRAFTS })
  }
  const drafts = session.accountId === accountId ? session.drafts : EMPTY_DRAFTS
  const setDrafts = (update) => {
    setSession((previous) => {
      if (previous.accountId !== accountId) return previous
      const next = update(previous.drafts)
      return next === previous.drafts ? previous : { accountId, drafts: next }
    })
  }
  const hasDrafts = Object.keys(drafts).length > 0

  useEffect(() => {
    if (!hasDrafts) return
    function confirmLeaving(event) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', confirmLeaving)
    return () => window.removeEventListener('beforeunload', confirmLeaving)
  }, [hasDrafts])

  return (
    <DraftContext.Provider value={{ drafts, setDrafts }}>
      {children}
    </DraftContext.Provider>
  )
}

export function useConsultationDraft(
  cycleId,
  kind,
  saved,
  writable = true,
  { showReadOnlyDraft = false } = {},
) {
  const { drafts, setDrafts } = useContext(DraftContext)
  const key = cycleId + ':' + kind
  const draft = drafts[key]
  const visibleDraft = (writable || showReadOnlyDraft) && draft
  const update = (change) => {
    setDrafts((previous) => {
      const current = previous[key]
      const next = change(current)
      if (next === current) return previous
      const updated = { ...previous }
      if (next === undefined) delete updated[key]
      else updated[key] = next
      return updated
    })
  }
  return {
    value: visibleDraft || saved,
    dirty: Boolean(visibleDraft),
    edit: (change) =>
      update((current) => {
        const next = change(current ?? saved)
        return JSON.stringify(next) === JSON.stringify(saved) ? undefined : next
      }),
    // A successful request clears precisely the draft it sent. A newer edit
    // made after navigating away and back remains in memory.
    clear: () => update((current) => (current === draft ? undefined : current)),
  }
}
