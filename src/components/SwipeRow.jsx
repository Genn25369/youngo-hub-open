import { useEffect, useRef, useState } from 'react'
import { TbCheck as Check, TbArchive as Archive } from 'react-icons/tb'
import {
  dragIntent,
  pastThreshold,
  pointerVelocity,
  prefersReducedMotion,
  resistedOffset,
  startsAtEdge,
  swipeOutcome,
} from '../../shared/actionPointSwipe.js'

const SLIDE_MS = 200

/**
 * A list row that can be dragged right to complete or left to archive.
 * Pointer Events cover touch, pen and mouse. Vertical scrolling stays native.
 * leaving is 'done' | 'archive' when the row is sliding out after a commit
 * from any source (swipe, tick or sheet button).
 */
export function SwipeRow({
  item,
  className = '',
  leaving = null,
  entering = false,
  swipeRight = 'done',
  swipeLeft = 'archive',
  onCommit,
  onLeft,
  children,
}) {
  const liRef = useRef(null)
  const drag = useRef(null)
  const raf = useRef(0)
  const suppressClick = useRef(false)
  const [offset, setOffset] = useState(0)
  const [phase, setPhase] = useState('idle') // idle | dragging | settling
  const [armed, setArmed] = useState(false)

  const setX = (x) => {
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(() => setOffset(x))
  }

  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  // Slide out, then collapse the row height.
  useEffect(() => {
    const li = liRef.current
    if (!li) return undefined
    if (!leaving) {
      li.style.height = ''
      li.style.opacity = ''
      return undefined
    }
    const reduced = prefersReducedMotion()
    const width = li.getBoundingClientRect().width
    const height = li.getBoundingClientRect().height
    li.style.height = height + 'px'
    setPhase('settling')
    if (reduced) {
      setOffset(0)
      li.style.opacity = '0'
    } else {
      setOffset(
        leaving === 'done' || leaving === 'restore-right' ? width : -width,
      )
    }
    const t1 = setTimeout(
      () => {
        li.style.height = '0px'
        li.style.opacity = '0'
      },
      reduced ? 60 : SLIDE_MS * 0.6,
    )
    const t2 = setTimeout(() => onLeft?.(item), reduced ? 140 : SLIDE_MS * 1.6)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [leaving])

  const onPointerDown = (e) => {
    if (leaving) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (startsAtEdge(e.clientX)) return
    drag.current = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      intent: null,
      samples: [{ x: e.clientX, t: e.timeStamp }],
      width: liRef.current?.getBoundingClientRect().width || 390,
      armed: false,
    }
  }

  const onPointerMove = (e) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x0
    const dy = e.clientY - d.y0
    if (!d.intent) {
      const intent = dragIntent(dx, dy)
      if (!intent) return
      d.intent = intent
      if (intent === 'horizontal') {
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          // Capture is best effort.
        }
        setPhase('dragging')
      }
    }
    if (d.intent !== 'horizontal') return
    d.samples.push({ x: e.clientX, t: e.timeStamp })
    if (d.samples.length > 6) d.samples.shift()
    const allowed = (dx > 0 && swipeRight) || (dx < 0 && swipeLeft)
    const moved = resistedOffset(dx, d.width)
    setX(allowed ? moved : moved * 0.15)
    const nowArmed = Boolean(allowed) && pastThreshold(dx, d.width)
    if (nowArmed !== d.armed) {
      d.armed = nowArmed
      setArmed(nowArmed)
      if (nowArmed && navigator.vibrate) {
        try {
          navigator.vibrate(10)
        } catch {
          // Vibration is optional.
        }
      }
    }
  }

  const finish = (e, cancelled) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (d.intent !== 'horizontal') return
    suppressClick.current = true
    setTimeout(() => {
      suppressClick.current = false
    }, 350)
    const dx = e.clientX - d.x0
    const velocity = pointerVelocity(d.samples)
    const outcome = cancelled ? null : swipeOutcome(dx, d.width, velocity)
    setArmed(false)
    const action =
      outcome === 'done' ? swipeRight : outcome === 'archive' ? swipeLeft : null
    if (action) {
      onCommit(item, action, outcome === 'done' ? 'restore-right' : 'archive')
      return
    }
    setPhase('settling')
    setOffset(0)
    setTimeout(() => setPhase('idle'), prefersReducedMotion() ? 0 : 260)
  }

  const onClickCapture = (e) => {
    if (suppressClick.current) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  const showRight = offset > 0
  const showLeft = offset < 0

  return (
    <li
      ref={liRef}
      className={
        'apSwipe' +
        (leaving ? ' is-leaving' : '') +
        (entering ? ' is-entering' : '') +
        (className ? ' ' + className : '')
      }
      data-item-id={item.id}
    >
      <div className="apSwipeBack" aria-hidden>
        {swipeRight && (
          <span
            className={
              'apSwipeAction apSwipeDone' +
              (showRight ? ' is-visible' : '') +
              (armed && showRight ? ' is-armed' : '')
            }
          >
            <Check size={26} strokeWidth={2.4} />
            <span>Done</span>
          </span>
        )}
        {swipeLeft && (
          <span
            className={
              'apSwipeAction ' +
              (swipeLeft === 'restore' ? 'apSwipeRestore' : 'apSwipeArchive') +
              (showLeft ? ' is-visible' : '') +
              (armed && showLeft ? ' is-armed' : '')
            }
          >
            <Archive size={24} strokeWidth={1.9} />
            <span>{swipeLeft === 'restore' ? 'Restore' : 'Archive'}</span>
          </span>
        )}
      </div>
      <div
        className={'apSwipeFront is-' + phase}
        style={{ transform: 'translate3d(' + offset + 'px, 0, 0)' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => finish(e, false)}
        onPointerCancel={(e) => finish(e, true)}
        onClickCapture={onClickCapture}
        onDragStart={(e) => e.preventDefault()}
      >
        {children}
      </div>
    </li>
  )
}
