import { useEffect, useRef } from 'react'

/**
 * Focus a control inside a SidePanel once the dialog is open. React's
 * `autoFocus` runs before the panel calls showModal(), which then moves focus
 * to the close button, so wait a frame.
 */
export function useFocusOnOpen() {
  const ref = useRef(null)
  useEffect(() => {
    const frame = requestAnimationFrame(() => ref.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [])
  return ref
}
