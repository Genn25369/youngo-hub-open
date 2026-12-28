import { useEffect, useMemo, useRef, useState } from 'react'
import {
  TbListCheck as ListCheck,
  TbChevronRight as ChevronRight,
  TbCalendarPlus as CalendarPlus,
  TbArrowUpRight as ArrowUpRight,
  TbSearch as Search,
  TbX as X,
  TbCircleCheck as CircleCheck,
  TbSquare as Square,
  TbSquareCheck as SquareCheck,
  TbArchive as Archive,
  TbArrowBackUp as Restore,
} from 'react-icons/tb'
import { useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import { A, Async, Empty, PageHeader, Section } from '../components/ui.jsx'
import { SwipeRow } from '../components/SwipeRow.jsx'
import {
  TIME_GROUPS,
  bonnLabel,
  collectItems,
  deadlineIcs,
  exactLocal,
  groupByTime,
  matchesSearch,
  nextDeadline,
  plainDeadline,
  typeFor,
} from '../../shared/actionPointList.js'

const UNDO_MS = 5000

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage can be unavailable (private mode); the page still works.
  }
}

function isExternal(href) {
  return /^https?:\/\//.test(href || '')
}

function Link({ href, className, children, ...rest }) {
  if (isExternal(href)) {
    return (
      <a
        className={className}
        href={href}
        target="_blank"
        rel="noreferrer"
        {...rest}
      >
        {children}
      </a>
    )
  }
  return (
    <A className={className} href={href} {...rest}>
      {children}
    </A>
  )
}

function downloadIcs(item) {
  const url = item.applyUrl || item.linkUrl || null
  const blob = new Blob([deadlineIcs(item, url)], {
    type: 'text/calendar;charset=utf-8',
  })
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download =
    String(item.title || 'deadline')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) + '.ics'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

function metaLine(item, now) {
  const type = typeFor(item)
  // Deadline right after the type, so it stays visible if the line is cut.
  const parts = [type.label]
  const plain = plainDeadline(item.deadlineAt, now, type.deadlineVerb)
  if (plain) parts.push(plain)
  if (item.wgLabel) parts.push(item.wgLabel)
  else if (item.detail && item.kind !== 'organisation') parts.push(item.detail)
  return parts
}

function Row({ item, now, done, archived, onToggleDone, onOpen, onRestore }) {
  const type = typeFor(item)
  const group = item.deadlineAt && Date.parse(item.deadlineAt) <= now
  return (
    <div
      className={
        'apRow' + (done ? ' is-done' : '') + (archived ? ' is-archived' : '')
      }
    >
      {archived ? (
        <button
          type="button"
          className="apCheck"
          aria-label={'Restore: ' + item.title}
          onClick={() => onRestore(item)}
        >
          <Restore size={26} strokeWidth={1.7} aria-hidden />
        </button>
      ) : (
        <button
          type="button"
          className="apCheck"
          aria-pressed={done}
          aria-label={(done ? 'Mark not done: ' : 'Mark done: ') + item.title}
          onClick={() => onToggleDone(item)}
        >
          {done ? (
            <SquareCheck size={28} strokeWidth={1.7} aria-hidden />
          ) : (
            <Square size={28} strokeWidth={1.7} aria-hidden />
          )}
        </button>
      )}
      <button
        type="button"
        className="apRowMain"
        onClick={() => onOpen(item)}
        aria-haspopup="dialog"
      >
        <span className="apRowTitle">{item.title}</span>
        <span className="apRowMeta">
          <span className="apType">{type.label}</span>
          {metaLine(item, now)
            .slice(1)
            .map((part, i) => (
              <span
                key={part + i}
                className={
                  i === 0 && item.deadlineAt
                    ? 'apWhen' + (group ? ' is-overdue' : '')
                    : undefined
                }
              >
                {' · ' + part}
              </span>
            ))}
        </span>
      </button>
      <ChevronRight
        size={20}
        strokeWidth={1.75}
        aria-hidden
        className="apChevron"
      />
    </div>
  )
}

function Sheet({
  item,
  now,
  done,
  archived,
  onToggleDone,
  onArchive,
  onRestore,
  onClose,
}) {
  const ref = useRef(null)
  const closeRef = useRef(null)
  const dragDown = useRef(null)
  const [dragY, setDragY] = useState(0)
  const [draggingSheet, setDraggingSheet] = useState(false)
  const onSheetDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    dragDown.current = { id: e.pointerId, y0: e.clientY, t0: e.timeStamp }
    setDraggingSheet(true)
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Capture is best effort.
    }
  }
  const onSheetMove = (e) => {
    const d = dragDown.current
    if (!d || d.id !== e.pointerId) return
    setDragY(Math.max(0, e.clientY - d.y0))
  }
  const onSheetUp = (e) => {
    const d = dragDown.current
    if (!d || d.id !== e.pointerId) return
    dragDown.current = null
    setDraggingSheet(false)
    const dy = e.clientY - d.y0
    const v = dy / Math.max(1, e.timeStamp - d.t0)
    if (dy > 110 || (dy > 40 && v > 0.5)) onClose()
    else setDragY(0)
  }
  useEffect(() => {
    const previous = document.activeElement
    closeRef.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      if (previous && previous.focus) previous.focus()
    }
  }, [onClose])
  if (!item) return null
  const type = typeFor(item)
  const primary = item.applyUrl || item.linkUrl
  const primaryLabel = item.applyUrl
    ? item.applyLabel || 'Apply'
    : item.linkLabel || 'Open'
  return (
    <div className="apSheetBackdrop" onClick={onClose}>
      <div
        ref={ref}
        className="apSheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="apSheetTitle"
        onClick={(e) => e.stopPropagation()}
        style={
          dragY
            ? { transform: 'translate3d(0, ' + dragY + 'px, 0)' }
            : undefined
        }
        data-dragging={draggingSheet ? 'true' : undefined}
      >
        <div
          className="apSheetGrab"
          onPointerDown={onSheetDown}
          onPointerMove={onSheetMove}
          onPointerUp={onSheetUp}
          onPointerCancel={onSheetUp}
        >
          <div className="apSheetHandle" aria-hidden />
        </div>
        <div className="apSheetHead">
          <span className="apType apTypeBig">{type.label}</span>
          <button
            ref={closeRef}
            type="button"
            className="apSheetClose"
            aria-label="Close details"
            onClick={onClose}
          >
            <X size={22} strokeWidth={1.9} aria-hidden />
          </button>
        </div>
        <h2 id="apSheetTitle" className="apSheetTitle">
          {item.title}
        </h2>
        <dl className="apSheetFacts">
          {item.wgLabel && (
            <>
              <dt>Working group</dt>
              <dd>
                {item.wgLabel}
                {item.kind === 'unfccc' ? ' · for the whole working group' : ''}
              </dd>
            </>
          )}
          {!item.wgLabel && item.detail && (
            <>
              <dt>Details</dt>
              <dd>{item.detail}</dd>
            </>
          )}
          <dt>{item.kind === 'task' ? 'Due' : 'Deadline'}</dt>
          <dd>
            {item.deadlineAt ? (
              <>
                <span>{exactLocal(item.deadlineAt)}</span>{' '}
                <span className="apBonn">{bonnLabel(item.deadlineAt)}</span>
                <span className="apPlain">
                  {plainDeadline(item.deadlineAt, now, type.deadlineVerb)}
                </span>
              </>
            ) : (
              'No deadline set'
            )}
          </dd>
        </dl>
        <div className="apSheetActions">
          {primary && (
            <a
              className="btn btn-primary apSheetBtn"
              href={primary}
              target="_blank"
              rel="noreferrer"
            >
              {primaryLabel}
              <ArrowUpRight size={18} strokeWidth={1.9} aria-hidden />
            </a>
          )}
          {item.href && item.href !== primary && (
            <Link className="btn btn-secondary apSheetBtn" href={item.href}>
              {item.kind === 'unfccc' ? 'Open in the Hub' : 'Open'}
              <ChevronRight size={18} strokeWidth={1.9} aria-hidden />
            </Link>
          )}
          {item.deadlineAt && (
            <button
              type="button"
              className="btn btn-secondary apSheetBtn"
              onClick={() => downloadIcs(item)}
            >
              <CalendarPlus size={18} strokeWidth={1.9} aria-hidden />
              Add to calendar
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary apSheetBtn"
            aria-pressed={done}
            onClick={() => onToggleDone(item)}
          >
            {done ? (
              <SquareCheck size={18} strokeWidth={1.9} aria-hidden />
            ) : (
              <Square size={18} strokeWidth={1.9} aria-hidden />
            )}
            {done ? 'Mark not done' : 'Mark done'}
          </button>
          {archived ? (
            <button
              type="button"
              className="btn btn-secondary apSheetBtn"
              onClick={() => onRestore(item)}
            >
              <Restore size={18} strokeWidth={1.9} aria-hidden />
              Restore from archive
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-secondary apSheetBtn"
              onClick={() => onArchive(item)}
            >
              <Archive size={18} strokeWidth={1.9} aria-hidden />
              Archive
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export function ActionPoints() {
  const query = useApi('/member/action-points')
  return (
    <div className="actionPointsPage">
      <PageHeader
        icon={ListCheck}
        title="Action points"
        description="What you can do next, grouped by when it is due."
      />
      <Async query={query}>{(data) => <ActionPointsView data={data} />}</Async>
    </div>
  )
}

function ActionPointsView({ data }) {
  const { account } = useAccount()
  const accountKey = String(data.accountId || account?.id || 'me')
  const doneKey = 'youngo.actionPoints.done.' + accountKey
  const archivedKey = 'youngo.actionPoints.archived.' + accountKey
  const filterKey = 'youngo.actionPoints.filter.' + accountKey
  const now = Date.now()
  const items = useMemo(() => collectItems(data), [data])
  const myGroups = useMemo(() => new Set(data.myGroups || []), [data])

  const [doneIds, setDoneIds] = useState(() => new Set(readJson(doneKey, [])))
  const [filter, setFilter] = useState(() => {
    const saved = readJson(filterKey, 'all')
    return typeof saved === 'string' ? saved : 'all'
  })
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(null)
  const [undo, setUndo] = useState(null)
  const undoTimer = useRef(null)
  const [showDone, setShowDone] = useState(false)
  const [archivedIds, setArchivedIds] = useState(
    () => new Set(readJson(archivedKey, [])),
  )
  const [showArchived, setShowArchived] = useState(false)
  // Rows sliding out after a commit: id -> 'done' | 'archive' | 'restore'.
  const [leaving, setLeaving] = useState({})
  // Rows that just came back (Undo or restore), for the entrance animation.
  const [entering, setEntering] = useState(null)

  useEffect(() => () => clearTimeout(undoTimer.current), [])

  const saveDone = (next) => {
    setDoneIds(next)
    writeJson(doneKey, [...next])
  }

  const chooseFilter = (key) => {
    setFilter(key)
    writeJson(filterKey, key)
  }

  const saveArchived = (next) => {
    setArchivedIds(next)
    writeJson(archivedKey, [...next])
  }

  const showUndo = (entry) => {
    clearTimeout(undoTimer.current)
    setUndo(entry)
    undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS)
  }

  const flashEntering = (id) => {
    setEntering(id)
    setTimeout(() => setEntering((cur) => (cur === id ? null : cur)), 400)
  }

  // Start the slide-out; the state change happens when the row has left.
  const beginLeave = (item, kind) => {
    if (leaving[item.id]) return
    setLeaving((cur) => ({ ...cur, [item.id]: kind }))
  }

  const finishLeave = (item) => {
    const kind = leaving[item.id]
    setLeaving((cur) => {
      const next = { ...cur }
      delete next[item.id]
      return next
    })
    if (kind === 'done') {
      const next = new Set(doneIds)
      next.add(item.id)
      saveDone(next)
      showUndo({ id: item.id, kind: 'done' })
    } else if (kind === 'archive') {
      const next = new Set(archivedIds)
      next.add(item.id)
      saveArchived(next)
      showUndo({ id: item.id, kind: 'archive' })
    }
  }

  const markDone = (item) => {
    if (doneIds.has(item.id)) {
      const next = new Set(doneIds)
      next.delete(item.id)
      saveDone(next)
      clearTimeout(undoTimer.current)
      setUndo(null)
      flashEntering(item.id)
      return
    }
    beginLeave(item, 'done')
  }

  const archiveItem = (item) => beginLeave(item, 'archive')

  const restoreItem = (item) => {
    const next = new Set(archivedIds)
    next.delete(item.id)
    saveArchived(next)
    flashEntering(item.id)
  }

  const toggleDone = (item) => {
    if (open) setOpen(null)
    markDone(item)
  }

  const undoLast = () => {
    if (!undo) return
    if (undo.kind === 'archive') {
      const next = new Set(archivedIds)
      next.delete(undo.id)
      saveArchived(next)
    } else {
      const next = new Set(doneIds)
      next.delete(undo.id)
      saveDone(next)
    }
    flashEntering(undo.id)
    clearTimeout(undoTimer.current)
    setUndo(null)
  }

  const chips = useMemo(() => {
    const list = [
      { key: 'all', label: 'All' },
      { key: 'mine', label: 'Mine' },
    ]
    const types = new Map()
    const groups = new Map()
    for (const item of items) {
      const t = typeFor(item)
      types.set(t.key, t.label)
      if (item.wg) groups.set(item.wg, item.wgLabel || item.wg)
    }
    for (const [key, label] of types) list.push({ key: 'type:' + key, label })
    for (const [key, label] of [...groups].sort((a, b) =>
      String(a[1]).localeCompare(String(b[1])),
    ))
      list.push({ key: 'wg:' + key, label })
    return list
  }, [items])

  const activeFilter = chips.some((c) => c.key === filter) ? filter : 'all'

  const isMine = (item) =>
    Boolean(item.mine) || (item.wg ? myGroups.has(item.wg) : false)

  const matchesFilter = (item) => {
    if (activeFilter === 'all') return true
    if (activeFilter === 'mine') return isMine(item)
    if (activeFilter.startsWith('type:'))
      return typeFor(item).key === activeFilter.slice(5)
    if (activeFilter.startsWith('wg:')) return item.wg === activeFilter.slice(3)
    return true
  }

  const visible = items.filter(
    (item) => matchesFilter(item) && matchesSearch(item, search),
  )
  const isLeaving = (item) => Boolean(leaving[item.id])
  const archivedItems = visible.filter(
    (item) => archivedIds.has(item.id) && !isLeaving(item),
  )
  const openItems = visible
    .filter(
      (item) =>
        (!doneIds.has(item.id) && !archivedIds.has(item.id)) || isLeaving(item),
    )
    .filter((item) => !(isLeaving(item) && archivedIds.has(item.id)))
  const doneItems = visible.filter(
    (item) =>
      doneIds.has(item.id) && !archivedIds.has(item.id) && !isLeaving(item),
  )
  const groups = groupByTime(openItems, now)
  const filtered = activeFilter !== 'all' || search.trim() !== ''
  const filterLabel =
    chips.find((c) => c.key === activeFilter)?.label || 'this filter'
  const next = nextDeadline(items, now)

  const clearFilters = () => {
    chooseFilter('all')
    setSearch('')
  }

  const rowProps = {
    now,
    onToggleDone: toggleDone,
    onOpen: setOpen,
    onRestore: restoreItem,
  }

  const swipeWrap = (item, content, opts = {}) => (
    <SwipeRow
      key={item.id}
      item={item}
      leaving={leaving[item.id] || null}
      entering={entering === item.id}
      swipeRight={opts.swipeRight === undefined ? 'done' : opts.swipeRight}
      swipeLeft={opts.swipeLeft === undefined ? 'archive' : opts.swipeLeft}
      onCommit={(it, action) => {
        if (action === 'done') beginLeave(it, 'done')
        else if (action === 'archive') beginLeave(it, 'archive')
        else if (action === 'restore') restoreItem(it)
      }}
      onLeft={finishLeave}
    >
      {content}
    </SwipeRow>
  )

  return (
    <>
      <div className="apControls">
        <div className="apSearch">
          <Search size={20} strokeWidth={1.8} aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search action points"
            aria-label="Search action points"
            enterKeyHint="search"
          />
          {search && (
            <button
              type="button"
              className="apSearchClear"
              aria-label="Clear search"
              onClick={() => setSearch('')}
            >
              <X size={20} strokeWidth={1.9} aria-hidden />
            </button>
          )}
        </div>
        <div className="apChips" role="group" aria-label="Filter action points">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className={
                'apChip' + (chip.key === activeFilter ? ' is-active' : '')
              }
              aria-pressed={chip.key === activeFilter}
              onClick={() => chooseFilter(chip.key)}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {items.length === 0 && (
        <Empty
          icon={CircleCheck}
          title="Nothing needs your attention"
          body="New calls, submissions and tasks will appear here."
        />
      )}

      {items.length > 0 && openItems.length === 0 && !filtered && (
        <Empty
          icon={CircleCheck}
          title="You're all caught up."
          body={
            next
              ? 'Next deadline: ' +
                next.title +
                ', ' +
                exactLocal(next.deadlineAt)
              : doneItems.length
                ? 'Everything here is marked done.'
                : 'New calls, submissions and tasks will appear here.'
          }
        />
      )}

      {items.length > 0 && visible.length === 0 && filtered && (
        <div className="apFilterEmpty" role="status">
          <p>
            {search.trim()
              ? 'Nothing matches "' + search.trim() + '"'
              : activeFilter === 'mine'
                ? 'Nothing due for you or your working groups.'
                : 'Nothing due for ' + filterLabel + '.'}
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={clearFilters}
          >
            See all action points
          </button>
        </div>
      )}

      {TIME_GROUPS.map((g) =>
        groups[g.key].length ? (
          <Section
            key={g.key}
            label={g.label}
            meta={
              groups[g.key].length +
              (groups[g.key].length === 1 ? ' item' : ' items')
            }
          >
            <ul
              className={'apList' + (g.key === 'overdue' ? ' is-overdue' : '')}
            >
              {groups[g.key].map((item) =>
                swipeWrap(item, <Row item={item} done={false} {...rowProps} />),
              )}
            </ul>
          </Section>
        ) : null,
      )}

      {doneItems.length > 0 && (
        <details
          className="apDone"
          open={showDone}
          onToggle={(e) => setShowDone(e.currentTarget.open)}
        >
          <summary>Done ({doneItems.length})</summary>
          <ul className="apList">
            {doneItems.map((item) =>
              swipeWrap(item, <Row item={item} done {...rowProps} />),
            )}
          </ul>
        </details>
      )}

      {archivedItems.length > 0 && (
        <details
          className="apDone apArchived"
          open={showArchived}
          onToggle={(e) => setShowArchived(e.currentTarget.open)}
        >
          <summary>Archived ({archivedItems.length})</summary>
          <ul className="apList">
            {archivedItems.map((item) =>
              swipeWrap(
                item,
                <Row
                  item={item}
                  archived
                  done={doneIds.has(item.id)}
                  {...rowProps}
                />,
                { swipeRight: null, swipeLeft: 'restore' },
              ),
            )}
          </ul>
        </details>
      )}

      <p className="actionFoot">
        Set-up steps are on your <A href="/profile">Profile</A>. Looking for
        fellowships, training and partner events?{' '}
        <A href="/opportunities">Open Opportunities</A>
      </p>

      {open && (
        <Sheet
          item={open}
          now={now}
          done={doneIds.has(open.id)}
          archived={archivedIds.has(open.id)}
          onToggleDone={toggleDone}
          onArchive={(item) => {
            setOpen(null)
            archiveItem(item)
          }}
          onRestore={(item) => {
            setOpen(null)
            restoreItem(item)
          }}
          onClose={() => setOpen(null)}
        />
      )}

      {undo && (
        <div className="notifUndoToast is-compact apUndo" role="status">
          <span>{undo.kind === 'archive' ? 'Archived' : 'Done'}</span>
          <button type="button" className="notifUndoBtn" onClick={undoLast}>
            Undo
          </button>
        </div>
      )}
    </>
  )
}
