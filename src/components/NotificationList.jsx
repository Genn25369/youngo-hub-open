import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  TbAlarm as Alarm,
  TbArrowLeft as ArrowLeft,
  TbArrowUpRight as ArrowUpRight,
  TbBell as Bell,
  TbCheck as Check,
  TbChecks as Checks,
  TbChevronLeft as ChevronLeft,
  TbChevronRight as ChevronRight,
  TbClipboardCheck as ClipboardCheck,
  TbExternalLink as ExternalLink,
  TbSpeakerphone as Megaphone,
  TbUsers as Users,
  TbWorldSearch as WorldSearch,
  TbArchive as Archive,
  TbMail as Mail,
} from 'react-icons/tb'
import { SwipeableNotification } from './SwipeableNotification.jsx'
import { apiGet, apiPost } from '../lib/api.js'
import { navigate } from '../lib/router.js'
import { setNotificationCounts } from '../lib/notificationCounts.js'
import {
  formatFullTimestamp,
  groupNotifications,
  notificationPreviewText,
  parseNotificationBody,
} from '../lib/notificationText.js'
import { A, Button, Empty, ErrorCard, Skeletons } from './ui.jsx'

export const NOTIFICATION_TABS = [
  { key: 'all', label: 'All' },
  { key: 'action', label: 'Action points' },
  { key: 'news', label: 'News & deadlines' },
]

const CATEGORY_META = {
  action_point: { icon: ClipboardCheck, label: 'Action' },
  deadline: { icon: Alarm, label: 'Deadline' },
  announcement: { icon: Megaphone, label: 'Announcement' },
  group_mail: { icon: Users, label: 'Working group' },
  policy_news: { icon: WorldSearch, label: 'Policy news' },
}

const TAB_FILTER = {
  all: () => true,
  action: (item) => item.category === 'action_point',
  news: (item) => item.category !== 'action_point',
}

export function relativeTime(value, now = Date.now()) {
  const at = new Date(value).getTime()
  if (!Number.isFinite(at)) return ''
  const minutes = Math.max(Math.round((now - at) / 60000), 0)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days} d ago`
  return new Date(at).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  })
}

function FormattedNotificationBody({ text, onNavigate }) {
  const { tokens } = useMemo(() => parseNotificationBody(text), [text])
  if (!tokens.length) return null
  return (
    <p className="notifReaderBody">
      {tokens.map((token, index) => {
        if (token.type === 'text') return <span key={index}>{token.value}</span>
        if (token.internal) {
          return (
            <A
              key={index}
              href={token.href}
              className="notifInlineLink"
              onClick={() => onNavigate?.()}
            >
              {token.label}
            </A>
          )
        }
        return (
          <a
            key={index}
            href={token.href}
            className="notifInlineLink"
            target="_blank"
            rel="noreferrer noopener"
          >
            {token.label}
            <ExternalLink size={13} strokeWidth={1.75} aria-hidden />
          </a>
        )
      })}
    </p>
  )
}

/**
 * The member's inbox.
 * - `compact` mode powers the anchored quick-peek popover (latest 6 items,
 *   clean 2-line preview, click navigates directly).
 * - Full mode powers `/notifications` as a Master-Detail split-pane inbox
 *   (scannable grouped feed on the left, full reading & action pane on the
 *   right, keyboard triage with ↑/↓/j/k/e/Enter).
 */
export function NotificationList({
  compact = false,
  limit,
  onNavigate,
  onCountsChange,
}) {
  const [tab, setTab] = useState('all')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [selectedId, setSelectedId] = useState(null)
  const [mobileReading, setMobileReading] = useState(false)
  const [state, setState] = useState({ items: null, error: '' })
  const [busy, setBusy] = useState(false)
  const listRef = useRef(null)
  const [openSwipe, setOpenSwipe] = useState(null)
  const [undo, setUndo] = useState(null)
  const [liveMessage, setLiveMessage] = useState('')
  const undoTimer = useRef(null)

  const fetchLimit = limit ?? (compact ? 8 : 50)

  const load = useCallback(async () => {
    try {
      const data = await apiGet(`/member/notifications?limit=${fetchLimit}`)
      setNotificationCounts(data)
      onCountsChange?.(data)
      setState({ items: data.items, error: '' })
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }))
    }
  }, [fetchLimit, onCountsChange])

  useEffect(() => {
    load()
  }, [load])

  const update = useCallback(
    (id, changes) =>
      setState((current) => ({
        ...current,
        items: current.items?.map((item) =>
          item.id === id ? { ...item, ...changes } : item,
        ),
      })),
    [],
  )

  const markRead = useCallback(
    (item) => {
      if (!item || item.readAt) return
      update(item.id, { readAt: new Date().toISOString() })
      apiPost('/member/notifications/read', { ids: [item.id] })
        .then((data) => {
          setNotificationCounts(data)
          onCountsChange?.(data)
        })
        .catch(() => {})
    },
    [onCountsChange, update],
  )

  const openDestination = useCallback(
    (item) => {
      markRead(item)
      onNavigate?.()
      navigate(item.actionUrl || '/')
    },
    [markRead, onNavigate],
  )

  const markAll = async () => {
    setBusy(true)
    try {
      const data = await apiPost('/member/notifications/read', { all: true })
      setNotificationCounts(data)
      onCountsChange?.(data)
      const at = new Date().toISOString()
      setState((current) => ({
        ...current,
        items: current.items?.map((item) => ({
          ...item,
          readAt: item.readAt || at,
        })),
      }))
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }))
    } finally {
      setBusy(false)
    }
  }

  const filteredItems = useMemo(() => {
    const base = (state.items || []).filter(TAB_FILTER[tab])
    const scoped = unreadOnly ? base.filter((item) => !item.readAt) : base
    return compact ? scoped.slice(0, limit ?? 6) : scoped
  }, [compact, limit, state.items, tab, unreadOnly])

  const groups = useMemo(
    () =>
      groupNotifications(filteredItems, {
        pinActions: tab !== 'action',
      }),
    [filteredItems, tab],
  )

  const orderedItems = useMemo(
    () => groups.flatMap((group) => group.items),
    [groups],
  )

  const activeItem = useMemo(() => {
    if (compact || !orderedItems.length) return null
    return (
      orderedItems.find((item) => item.id === selectedId) || orderedItems[0]
    )
  }, [compact, orderedItems, selectedId])

  const selectItem = useCallback(
    (item, { openMobile = true } = {}) => {
      if (!item) return
      setSelectedId(item.id)
      if (openMobile) {
        setMobileReading(true)
        if (typeof window !== 'undefined' && window.innerWidth <= 960) {
          window.scrollTo({ top: 0, behavior: 'auto' })
        }
      }
      markRead(item)
    },
    [markRead],
  )

  const markUnread = useCallback(
    (item) => {
      if (!item || !item.readAt) return
      update(item.id, { readAt: null })
      setLiveMessage(`Marked as unread: ${item.title}`)
      apiPost('/member/notifications/unread', { ids: [item.id] })
        .then((data) => {
          setNotificationCounts(data)
          onCountsChange?.(data)
        })
        .catch(() => update(item.id, { readAt: item.readAt }))
    },
    [onCountsChange, update],
  )

  const toggleRead = useCallback(
    (item) => {
      if (!item) return
      if (item.readAt) markUnread(item)
      else {
        markRead(item)
        setLiveMessage(`Marked as read: ${item.title}`)
      }
    },
    [markRead, markUnread],
  )

  const undoDismiss = useCallback(async () => {
    const pending = undo
    if (!pending) return
    clearTimeout(undoTimer.current)
    setUndo(null)
    try {
      const data = await apiPost(
        `/member/notifications/${pending.item.id}/unarchive`,
        { restoreUnread: !pending.item.readAt },
      )
      setNotificationCounts(data)
      onCountsChange?.(data)
      setState((current) => {
        const items = current.items || []
        if (items.some((entry) => entry.id === pending.item.id)) return current
        const next = [...items]
        next.splice(Math.min(pending.index, next.length), 0, pending.item)
        return { ...current, items: next }
      })
      if (!compact) setSelectedId(pending.item.id)
      setLiveMessage(`Restored: ${pending.item.title}`)
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }))
    }
  }, [compact, onCountsChange, undo])

  useEffect(() => () => clearTimeout(undoTimer.current), [])

  const archive = useCallback(
    async (item) => {
      const currentIndex = orderedItems.findIndex((row) => row.id === item.id)
      const stateIndex = (state.items || []).findIndex(
        (row) => row.id === item.id,
      )
      try {
        const data = await apiPost(`/member/notifications/${item.id}/archive`)
        setNotificationCounts(data)
        onCountsChange?.(data)
        setState((current) => ({
          ...current,
          items: current.items?.filter((entry) => entry.id !== item.id),
        }))
        clearTimeout(undoTimer.current)
        setUndo({ item, index: Math.max(stateIndex, 0) })
        undoTimer.current = setTimeout(() => setUndo(null), 5000)
        setLiveMessage(`Dismissed: ${item.title}. Undo available.`)
        if (!compact && selectedId === item.id) {
          const next =
            orderedItems[currentIndex + 1] || orderedItems[currentIndex - 1]
          setSelectedId(next ? next.id : null)
          if (!next) setMobileReading(false)
        }
      } catch (error) {
        setState((current) => ({ ...current, error: error.message }))
      }
    },
    [compact, onCountsChange, orderedItems, selectedId, state.items],
  )

  // Keyboard triage inside the full inbox (↑/↓/j/k to step, e to archive).
  useEffect(() => {
    if (compact || !orderedItems.length) return undefined
    const handleKey = (event) => {
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const currentIndex = Math.max(
        orderedItems.findIndex((item) => item.id === activeItem?.id),
        0,
      )
      if (event.key === 'ArrowDown' || event.key === 'j') {
        event.preventDefault()
        const next =
          orderedItems[Math.min(currentIndex + 1, orderedItems.length - 1)]
        if (next) selectItem(next, { openMobile: false })
      } else if (event.key === 'ArrowUp' || event.key === 'k') {
        event.preventDefault()
        const prev = orderedItems[Math.max(currentIndex - 1, 0)]
        if (prev) selectItem(prev, { openMobile: false })
      } else if (event.key === 'e' && activeItem) {
        event.preventDefault()
        archive(activeItem)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [activeItem, archive, compact, orderedItems, selectItem])

  const unreadHere = state.items?.some((item) => !item.readAt)
  const counts = Object.fromEntries(
    NOTIFICATION_TABS.map((entry) => [
      entry.key,
      (state.items || []).filter(
        (item) => !item.readAt && TAB_FILTER[entry.key](item),
      ).length,
    ]),
  )

  const renderRow = (item) => {
    const meta = CATEGORY_META[item.category] || CATEGORY_META.announcement
    const Icon = meta.icon
    const isSelected = !compact && activeItem?.id === item.id
    const preview = notificationPreviewText(item.body)

    return (
      <SwipeableNotification
        key={item.id}
        unread={!item.readAt}
        title={item.title}
        openSide={openSwipe?.id === item.id ? openSwipe.side : null}
        onOpenChange={(side) =>
          setOpenSwipe(side ? { id: item.id, side } : null)
        }
        onToggleRead={() => toggleRead(item)}
        onDismiss={() => archive(item)}
      >
        <div
          className={`notifItem${item.readAt ? '' : ' is-unread'}${
            item.priority === 'urgent' ? ' is-urgent' : ''
          }${isSelected ? ' is-selected' : ''}`}
        >
          <span className="notifIcon" aria-hidden>
            <Icon size={17} strokeWidth={1.75} />
          </span>
          <button
            type="button"
            className="notifBody"
            aria-current={isSelected ? 'true' : undefined}
            onClick={() => (compact ? openDestination(item) : selectItem(item))}
          >
            <span className="notifMeta">
              {!item.readAt && (
                <span className="notifDot" role="img" aria-label="Unread" />
              )}
              <span>{item.scopeLabel || meta.label}</span>
              <span aria-hidden>·</span>
              <time dateTime={item.createdAt}>
                {relativeTime(item.createdAt)}
              </time>
            </span>
            <span className="notifTitle">{item.title}</span>
            {preview && <span className="notifText">{preview}</span>}
            {compact && item.actionLabel && (
              <span className="notifAction">{item.actionLabel}</span>
            )}
          </button>
          <span className="notifTools">
            {!item.readAt ? (
              <button
                type="button"
                className="iconButton notifToolBtn"
                title="Mark as read"
                aria-label={`Mark as read: ${item.title}`}
                onClick={() => markRead(item)}
              >
                <Check size={15} strokeWidth={1.9} aria-hidden />
              </button>
            ) : (
              <button
                type="button"
                className="iconButton notifToolBtn"
                title="Mark as unread"
                aria-label={`Mark as unread: ${item.title}`}
                onClick={() => markUnread(item)}
              >
                <Mail size={15} strokeWidth={1.9} aria-hidden />
              </button>
            )}
            <button
              type="button"
              className="iconButton notifToolBtn"
              title="Archive"
              aria-label={`Archive: ${item.title}`}
              onClick={() => archive(item)}
            >
              <Archive size={15} strokeWidth={1.8} aria-hidden />
            </button>
          </span>
        </div>
      </SwipeableNotification>
    )
  }

  const activeIndex = activeItem
    ? orderedItems.findIndex((item) => item.id === activeItem.id)
    : -1
  const prevItem = activeIndex > 0 ? orderedItems[activeIndex - 1] : null
  const nextItem =
    activeIndex >= 0 && activeIndex < orderedItems.length - 1
      ? orderedItems[activeIndex + 1]
      : null

  const readerLinks = useMemo(() => {
    if (!activeItem?.body) return []
    return parseNotificationBody(activeItem.body).links.filter(
      (link) => link.href !== activeItem.actionUrl,
    )
  }, [activeItem])

  return (
    <div
      className={`notifList${compact ? ' is-compact' : ' is-inbox'}${
        mobileReading ? ' is-reading' : ''
      }`}
    >
      <div className="notifToolbar notifToolbarSticky">
        <div
          className="agendaFilters"
          role="group"
          aria-label="Filter notifications"
        >
          {NOTIFICATION_TABS.map((entry) => (
            <button
              key={entry.key}
              type="button"
              className="agendaFilter"
              aria-pressed={tab === entry.key}
              onClick={() => setTab(entry.key)}
            >
              {entry.label}
              {counts[entry.key] > 0 && (
                <span className="mono">{counts[entry.key]}</span>
              )}
            </button>
          ))}
          {!compact && (
            <button
              type="button"
              className="agendaFilter"
              aria-pressed={unreadOnly}
              onClick={() => setUnreadOnly((value) => !value)}
            >
              Unread only
            </button>
          )}
        </div>
        <Button
          sm
          variant="ghost"
          disabled={busy || !unreadHere}
          onClick={markAll}
        >
          <Checks size={16} strokeWidth={1.75} aria-hidden />
          Mark all read
        </Button>
      </div>

      {state.error && <ErrorCard message={state.error} onRetry={load} />}
      {!state.items && !state.error && <Skeletons n={3} />}
      {state.items && orderedItems.length === 0 && (
        <Empty
          icon={Bell}
          title={
            unreadOnly
              ? 'No unread notifications'
              : tab === 'all'
                ? 'You’re all caught up'
                : 'Nothing here'
          }
          body="News, deadlines and tasks assigned to you will appear here."
        />
      )}

      {orderedItems.length > 0 && compact && (
        <div className="notifFeedGroups" ref={listRef}>
          {groups.map((group) => (
            <section className="notifGroup" key={group.key}>
              {groups.length > 1 && (
                <p className="notifGroupLabel">{group.label}</p>
              )}
              <ul className="notifItems" aria-label={group.label}>
                {group.items.map(renderRow)}
              </ul>
            </section>
          ))}
        </div>
      )}

      {orderedItems.length > 0 && !compact && (
        <div className="notifInboxSplit">
          <div className="notifInboxFeed" ref={listRef}>
            {groups.map((group) => (
              <section className="notifGroup" key={group.key}>
                <p className="notifGroupLabel">
                  <span>{group.label}</span>
                  <span className="mono">{group.items.length}</span>
                </p>
                <ul className="notifItems" aria-label={group.label}>
                  {group.items.map(renderRow)}
                </ul>
              </section>
            ))}
          </div>

          {activeItem && (
            <article className="card notifReader" aria-label={activeItem.title}>
              <div className="notifReaderMobileBar">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm notifMobileBackBtn"
                  onClick={() => setMobileReading(false)}
                >
                  <ArrowLeft size={17} strokeWidth={2} aria-hidden />
                  <span>Inbox</span>
                </button>
                {orderedItems.length > 1 && (
                  <div
                    className="notifMobileStepper"
                    aria-label="Step through notifications"
                  >
                    <button
                      type="button"
                      className="iconButton notifStepperBtn"
                      aria-label="Previous notification"
                      disabled={!prevItem}
                      onClick={() => prevItem && selectItem(prevItem)}
                    >
                      <ChevronLeft size={18} strokeWidth={2} aria-hidden />
                    </button>
                    <span className="mono notifStepperCount">
                      {activeIndex + 1}/{orderedItems.length}
                    </span>
                    <button
                      type="button"
                      className="iconButton notifStepperBtn"
                      aria-label="Next notification"
                      disabled={!nextItem}
                      onClick={() => nextItem && selectItem(nextItem)}
                    >
                      <ChevronRight size={18} strokeWidth={2} aria-hidden />
                    </button>
                  </div>
                )}
              </div>
              <header className="notifReaderHeader">
                <div className="notifReaderBadges">
                  <span
                    className={`chip ${
                      activeItem.priority === 'urgent'
                        ? 'chip-danger'
                        : activeItem.category === 'action_point'
                          ? 'chip-accent'
                          : 'chip-neutral'
                    }`}
                  >
                    {activeItem.scopeLabel ||
                      (
                        CATEGORY_META[activeItem.category] ||
                        CATEGORY_META.announcement
                      ).label}
                  </span>
                  <time
                    className="meta"
                    dateTime={activeItem.createdAt}
                    title={formatFullTimestamp(activeItem.createdAt)}
                  >
                    {formatFullTimestamp(activeItem.createdAt)} ·{' '}
                    {relativeTime(activeItem.createdAt)}
                  </time>
                </div>
                <div className="notifReaderHeaderActions">
                  <Button
                    sm
                    variant="ghost"
                    onClick={() => archive(activeItem)}
                    title="Archive (shortcut: e)"
                  >
                    <Archive size={16} strokeWidth={1.75} aria-hidden />
                    Archive
                  </Button>
                </div>
              </header>

              <h2 className="notifReaderTitle">{activeItem.title}</h2>

              {activeItem.body ? (
                <FormattedNotificationBody
                  text={activeItem.body}
                  onNavigate={onNavigate}
                />
              ) : (
                <p className="meta">
                  Open the destination below to view the full context.
                </p>
              )}

              {readerLinks.length > 0 && (
                <div className="notifLinkChips" aria-label="Mentioned links">
                  {readerLinks.map((link) =>
                    link.internal ? (
                      <A
                        key={link.href}
                        href={link.href}
                        className="notifLinkChip"
                      >
                        <span>{link.label}</span>
                        <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden />
                      </A>
                    ) : (
                      <a
                        key={link.href}
                        href={link.href}
                        className="notifLinkChip"
                        target="_blank"
                        rel="noreferrer noopener"
                      >
                        <span>{link.label}</span>
                        <ExternalLink size={14} strokeWidth={1.8} aria-hidden />
                      </a>
                    ),
                  )}
                </div>
              )}

              <footer className="notifReaderFooter">
                {activeItem.actionUrl && (
                  <Button
                    variant="primary"
                    onClick={() => openDestination(activeItem)}
                  >
                    <span>{activeItem.actionLabel || 'Open'}</span>
                    <ArrowUpRight size={17} strokeWidth={1.9} aria-hidden />
                  </Button>
                )}
                <span className="notifShortcutsHint">
                  <span className="kbd">↑</span>
                  <span className="kbd">↓</span> navigate ·{' '}
                  <span className="kbd">e</span> archive
                </span>
              </footer>
            </article>
          )}
        </div>
      )}
      <p className="srOnly" role="status" aria-live="polite">
        {liveMessage}
      </p>
      {undo &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={`notifUndoToast${compact ? ' is-compact' : ''}`}
            role="status"
          >
            <span>Notification dismissed</span>
            <button
              type="button"
              className="notifUndoBtn"
              onClick={undoDismiss}
            >
              Undo
            </button>
          </div>,
          document.body,
        )}
    </div>
  )
}
