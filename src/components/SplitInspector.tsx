import { useEffect, type ReactNode } from 'react'
import { TbArrowLeft, TbX } from 'react-icons/tb'

/**
 * Non-modal Master-Detail inspector pane. Sits beside a list inside the main
 * canvas (no backdrop blur, no scroll lock, sidebar and list stay clickable).
 * On narrow screens it becomes an inline full-width view with a Back control.
 */
export function SplitInspector({
  title,
  onClose,
  children,
  actions,
  className = '',
  backLabel = 'Back to list',
}: {
  title: string
  onClose: () => void
  children: ReactNode
  actions?: ReactNode
  className?: string
  backLabel?: string
}) {
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 960) {
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
  }, [title])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return
      }
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  return (
    <aside
      className={`splitInspector card ${className}`.trim()}
      aria-label={title}
    >
      <div className="splitInspectorToolbar">
        <button
          type="button"
          className="btn btn-ghost btn-sm splitInspectorBack"
          onClick={onClose}
        >
          <TbArrowLeft size={16} strokeWidth={2} aria-hidden />
          <span>{backLabel}</span>
        </button>
        <h2 className="splitInspectorTitle">{title}</h2>
        {actions && <div className="splitInspectorActions">{actions}</div>}
        <button
          type="button"
          className="iconButton splitInspectorClose"
          aria-label={`Close ${title.toLowerCase()}`}
          onClick={onClose}
        >
          <TbX size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      <div className="splitInspectorBody">{children}</div>
    </aside>
  )
}
