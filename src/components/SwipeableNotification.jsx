import { useEffect, useRef, useState } from 'react'
import {
  TbArchive as Archive,
  TbMail as Mail,
  TbMailOpened as MailOpened,
} from 'react-icons/tb'
import {
  SWIPE,
  haptic,
  lockDirection,
  resist,
  resolveSwipe,
} from '../lib/notificationSwipe.js'

/**
 * Wraps one notification row with iOS/Android-style horizontal swipes.
 * - Swipe right: toggle read / unread (full swipe commits, partial reveals the button).
 * - Swipe left: dismiss (full swipe commits, partial reveals the Dismiss button).
 * Vertical movement is left to native scrolling (touch-action: pan-y) once the
 * direction locks to vertical. Transforms only, so it stays on the compositor.
 */
export function SwipeableNotification({
  unread,
  openSide,
  onOpenChange,
  onToggleRead,
  onDismiss,
  children,
}) {
  const rootRef = useRef(null)
  const frontRef = useRef(null)
  const gesture = useRef(null)
  const suppressClick = useRef(false)
  const [dragging, setDragging] = useState(false)
  const [offset, setOffset] = useState(0)
  const [leaving, setLeaving] = useState(false)

  const restingOffset =
    openSide === 'right'
      ? SWIPE.reveal
      : openSide === 'left'
        ? -SWIPE.reveal
        : 0

  useEffect(() => {
    if (!dragging && !leaving) setOffset(restingOffset)
  }, [restingOffset, dragging, leaving])

  const width = () => rootRef.current?.getBoundingClientRect().width || 320

  const onPointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (event.target.closest?.('.notifSwipeAction')) return
    gesture.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startOffset: restingOffset,
      lock: null,
      lastX: event.clientX,
      lastT: event.timeStamp,
      velocity: 0,
      moved: false,
    }
  }

  const onPointerMove = (event) => {
    const g = gesture.current
    if (!g || g.id !== event.pointerId) return
    const dx = event.clientX - g.x
    const dy = event.clientY - g.y
    if (!g.lock) {
      g.lock = lockDirection(dx, dy)
      if (g.lock === 'x') {
        setDragging(true)
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId)
        } catch {
          /* capture is optional */
        }
      } else if (g.lock === 'y') {
        gesture.current = null
        return
      }
    }
    if (g.lock !== 'x') return
    g.moved = true
    const dt = event.timeStamp - g.lastT
    if (dt > 0) g.velocity = (event.clientX - g.lastX) / dt
    g.lastX = event.clientX
    g.lastT = event.timeStamp
    setOffset(resist(g.startOffset + dx, width()))
  }

  const finish = (event, cancelled = false) => {
    const g = gesture.current
    if (!g || g.id !== event.pointerId) return
    gesture.current = null
    if (g.lock !== 'x') return
    setDragging(false)
    if (g.moved) {
      suppressClick.current = true
      setTimeout(() => {
        suppressClick.current = false
      }, 350)
    }
    const dx = g.startOffset + (event.clientX - g.x)
    const result = cancelled
      ? 'close'
      : resolveSwipe({ dx, velocity: g.velocity, width: width() })
    if (result === 'toggle-read') {
      haptic(10)
      setOffset(0)
      onOpenChange?.(null)
      onToggleRead?.()
    } else if (result === 'dismiss') {
      haptic(15)
      setLeaving(true)
      setOffset(-width())
      onOpenChange?.(null)
      const reduce =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      setTimeout(() => onDismiss?.(), reduce ? 0 : 180)
    } else if (result === 'open-right') {
      haptic(6)
      onOpenChange?.('right')
      setOffset(SWIPE.reveal)
    } else if (result === 'open-left') {
      haptic(6)
      onOpenChange?.('left')
      setOffset(-SWIPE.reveal)
    } else {
      onOpenChange?.(null)
      setOffset(0)
    }
  }

  const onClickCapture = (event) => {
    if (suppressClick.current) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (openSide) {
      event.preventDefault()
      event.stopPropagation()
      onOpenChange?.(null)
    }
  }

  const showRight = offset > 0 || openSide === 'right'
  const showLeft = offset < 0 || openSide === 'left'

  return (
    <li
      ref={rootRef}
      className={`notifSwipe${dragging ? ' is-dragging' : ''}${
        openSide ? ' is-open' : ''
      }`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => finish(event)}
      onPointerCancel={(event) => finish(event, true)}
      onClickCapture={onClickCapture}
    >
      <div
        className="notifSwipeActions notifSwipeActions--read"
        aria-hidden={!showRight}
        style={{ opacity: showRight ? 1 : 0 }}
      >
        <button
          type="button"
          className="notifSwipeAction notifSwipeAction--read"
          tabIndex={openSide === 'right' ? 0 : -1}
          onClick={() => {
            onOpenChange?.(null)
            onToggleRead?.()
          }}
        >
          {unread ? (
            <MailOpened size={20} strokeWidth={1.8} aria-hidden />
          ) : (
            <Mail size={20} strokeWidth={1.8} aria-hidden />
          )}
          <span>{unread ? 'Read' : 'Unread'}</span>
        </button>
      </div>
      <div
        className="notifSwipeActions notifSwipeActions--dismiss"
        aria-hidden={!showLeft}
        style={{ opacity: showLeft ? 1 : 0 }}
      >
        <button
          type="button"
          className="notifSwipeAction notifSwipeAction--dismiss"
          tabIndex={openSide === 'left' ? 0 : -1}
          onClick={() => {
            onOpenChange?.(null)
            onDismiss?.()
          }}
        >
          <Archive size={20} strokeWidth={1.8} aria-hidden />
          <span>Dismiss</span>
        </button>
      </div>
      <div
        ref={frontRef}
        className="notifSwipeFront"
        style={{ transform: `translate3d(${offset}px, 0, 0)` }}
      >
        {children}
      </div>
    </li>
  )
}
