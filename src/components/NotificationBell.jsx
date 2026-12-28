import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { shouldCloseSheet } from '../lib/notificationSwipe.js'
import { createPortal } from 'react-dom'
import {
  TbArrowRight as ArrowRight,
  TbBell as Bell,
  TbX as CloseIcon,
} from 'react-icons/tb'
import { A } from './ui.jsx'
import { NotificationList } from './NotificationList.jsx'
import { useNotificationCounts } from '../lib/notificationCounts.js'
import { navigate, usePath } from '../lib/router.js'

/**
 * Hybrid Notifications trigger:
 * - Shows active nav state when viewing `/notifications`.
 * - Desktop (`variant="nav"`): opens a lightweight, non-blocking anchored
 *   popover beside the sidebar trigger (no backdrop, no blur, sidebar live).
 * - Mobile (`variant="icon"`): opens a touch-friendly bottom sheet on phones
 *   (and topbar-anchored sheet on tablets) with a crisp non-blurred scrim and
 *   a direct link to the full inbox.
 */
export function NotificationBell({ variant = 'nav' }) {
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState(null)
  const [isPhone, setIsPhone] = useState(false)
  const triggerRef = useRef(null)
  const popoverRef = useRef(null)
  const sheetDrag = useRef(null)
  const [sheetDragY, setSheetDragY] = useState(0)
  const [sheetDragging, setSheetDragging] = useState(false)
  const path = usePath()
  const onInbox = path === '/notifications'
  const { unread, urgent } = useNotificationCounts({ refreshOn: path })

  const label = unread
    ? `Notifications, ${unread} unread${urgent ? `, ${urgent} urgent` : ''}`
    : 'Notifications'
  const badge =
    unread > 0 ? (
      <span className={`notifBadge${urgent ? ' is-urgent' : ''}`} aria-hidden>
        {unread > 99 ? '99+' : unread}
      </span>
    ) : null

  // Close quick-peek whenever route changes.
  useEffect(() => {
    setOpen(false)
  }, [path])

  // Track narrow phone viewport for bottom-sheet presentation.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const media = window.matchMedia('(max-width: 640px)')
    const sync = () => setIsPhone(media.matches)
    sync()
    media.addEventListener?.('change', sync)
    return () => media.removeEventListener?.('change', sync)
  }, [])

  // Prevent background page scroll only when the mobile bottom sheet is open.
  useEffect(() => {
    if (!open || variant !== 'icon' || !isPhone) return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [open, variant, isPhone])

  // Position the anchored popover next to its trigger (desktop sidebar or
  // tablet topbar). On phones (`<= 640px`) CSS anchors the bottom sheet cleanly.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return undefined
    const position = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      if (variant === 'nav') {
        const maxTop = Math.max(12, window.innerHeight - 540)
        setAnchor({
          mode: 'sidebar',
          top: Math.max(12, Math.min(rect.top - 8, maxTop)),
          left: Math.min(rect.right + 10, window.innerWidth - 404),
        })
      } else if (window.innerWidth <= 640) {
        setAnchor({ mode: 'sheet' })
      } else {
        setAnchor({
          mode: 'topbar',
          top: rect.bottom + 8,
          right: 12,
        })
      }
    }
    position()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [open, variant])

  // Dismiss on Escape or outside click.
  useEffect(() => {
    if (!open) return undefined
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    const handlePointer = (event) => {
      const target = event.target
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target) ||
        target.closest?.('.notifUndoToast')
      ) {
        return
      }
      setOpen(false)
    }
    window.addEventListener('keydown', handleKey)
    document.addEventListener('pointerdown', handlePointer)
    return () => {
      window.removeEventListener('keydown', handleKey)
      document.removeEventListener('pointerdown', handlePointer)
    }
  }, [open])

  // Drag the sheet down by its handle or header to close it (phones only).
  const onSheetPointerDown = (event) => {
    if (!isSheetMode) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (event.target.closest?.('button, a')) return
    sheetDrag.current = {
      id: event.pointerId,
      y: event.clientY,
      t: event.timeStamp,
      lastY: event.clientY,
      velocity: 0,
    }
    setSheetDragging(true)
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      /* optional */
    }
  }
  const onSheetPointerMove = (event) => {
    const d = sheetDrag.current
    if (!d || d.id !== event.pointerId) return
    const dy = Math.max(0, event.clientY - d.y)
    const dt = event.timeStamp - d.t
    if (dt > 0) d.velocity = (event.clientY - d.lastY) / dt
    d.lastY = event.clientY
    d.t = event.timeStamp
    setSheetDragY(dy)
  }
  const onSheetPointerEnd = (event) => {
    const d = sheetDrag.current
    if (!d || d.id !== event.pointerId) return
    sheetDrag.current = null
    setSheetDragging(false)
    const dy = Math.max(0, event.clientY - d.y)
    const height = popoverRef.current?.getBoundingClientRect().height || 600
    if (
      event.type !== 'pointercancel' &&
      shouldCloseSheet({ dy, velocity: d.velocity, height })
    ) {
      closePopover()
    }
    setSheetDragY(0)
  }

  const closePopover = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  const handleTrigger = (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) {
      setOpen(false)
      navigate('/notifications')
      return
    }
    if (onInbox) {
      setOpen(false)
      return
    }
    setOpen((value) => !value)
  }

  const isSheetMode =
    variant === 'icon' && (isPhone || anchor?.mode === 'sheet')
  const popoverStyle =
    anchor?.mode === 'sidebar'
      ? { top: `${anchor.top}px`, left: `${anchor.left}px` }
      : anchor?.mode === 'topbar'
        ? { top: `${anchor.top}px`, right: `${anchor.right}px` }
        : undefined

  return (
    <>
      {variant === 'icon' ? (
        <button
          ref={triggerRef}
          type="button"
          className={`btn btn-ghost btn-sm notifBellIcon${
            open || onInbox ? ' active' : ''
          }`}
          aria-label={label}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-current={onInbox ? 'page' : undefined}
          onClick={handleTrigger}
        >
          <Bell size={21} strokeWidth={1.75} aria-hidden />
          {badge}
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          className={`navItem sidebarSearch notifBellNav${
            onInbox ? ' active' : ''
          }${open ? ' is-open' : ''}`}
          aria-label={label}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-current={onInbox ? 'page' : undefined}
          onClick={handleTrigger}
        >
          <Bell size={18} strokeWidth={1.75} aria-hidden />
          <span>Notifications</span>
          {badge}
        </button>
      )}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            {variant === 'icon' && (
              <button
                type="button"
                className="notifPopoverBackdrop"
                aria-label="Close notifications"
                onClick={closePopover}
              />
            )}
            <section
              ref={popoverRef}
              className={`notifPopover${
                isSheetMode
                  ? ' is-sheet'
                  : anchor?.mode === 'topbar'
                    ? ' is-topbar'
                    : ' is-sidebar'
              }`}
              style={
                isSheetMode
                  ? sheetDragY
                    ? { transform: 'translate3d(0, ' + sheetDragY + 'px, 0)' }
                    : undefined
                  : popoverStyle
              }
              data-dragging={isSheetMode && sheetDragging ? 'true' : undefined}
              role="dialog"
              aria-modal={isSheetMode ? 'true' : 'false'}
              aria-label="Recent notifications"
            >
              {isSheetMode && (
                <div
                  className="notifSheetGrab"
                  onPointerDown={onSheetPointerDown}
                  onPointerMove={onSheetPointerMove}
                  onPointerUp={onSheetPointerEnd}
                  onPointerCancel={onSheetPointerEnd}
                >
                  <span className="notifSheetHandle" aria-hidden />
                </div>
              )}
              <header
                className="notifPopoverHeader"
                onPointerDown={onSheetPointerDown}
                onPointerMove={onSheetPointerMove}
                onPointerUp={onSheetPointerEnd}
                onPointerCancel={onSheetPointerEnd}
              >
                <div className="notifPopoverHeading">
                  <h2>Notifications</h2>
                  {badge}
                </div>
                <button
                  type="button"
                  className="iconButton notifPopoverClose"
                  aria-label="Close notifications preview"
                  onClick={closePopover}
                >
                  <CloseIcon size={18} strokeWidth={1.85} aria-hidden />
                </button>
              </header>
              <div className="notifPopoverBody">
                <NotificationList
                  compact
                  limit={30}
                  onNavigate={() => setOpen(false)}
                />
              </div>
              <footer className="notifPopoverFooter">
                <A
                  href="/notifications"
                  className="notifPopoverInboxLink"
                  onClick={() => setOpen(false)}
                >
                  <span>Open full inbox</span>
                  <ArrowRight size={17} strokeWidth={1.9} aria-hidden />
                </A>
              </footer>
            </section>
          </>,
          document.body,
        )}
    </>
  )
}
