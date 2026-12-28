import { useEffect, useMemo, useRef, useState } from 'react'
import { A, BackLink } from './ui.jsx'
import { apiGet } from '../lib/api.js'
import { navigate } from '../lib/router.js'
import { workingGroupIcon } from '../lib/workingGroupIcons.js'
import {
  OPERATIONAL_GROUP_SLUGS,
  WORKING_GROUPS,
  workingGroupLabel,
  workingGroupTopic,
} from '../../shared/workingGroups.js'
import {
  TbArrowRight as ArrowRight,
  TbCheck as Check,
  TbChevronDown as ChevronDown,
  TbCircleCheck as CircleCheck,
  TbCompass as Compass,
  TbLock as Lock,
  TbSearch as Search,
} from 'react-icons/tb'

/**
 * Shared top bar for Working Group spaces (/groups/:slug, /workspace/:slug,
 * /groups/:slug/:taskForce). Pairs back navigation and a
 * keyboard-navigable group switcher with a sticky Overview / Member workspace bar.
 * `children` is the page's own heading, so the group's name comes before the tabs.
 */
export function GroupSpaceBar({
  slug,
  group = null,
  activeTab = 'overview',
  unlocked = false,
  anchors = [],
  backHref = '/groups',
  backLabel = 'Working groups',
  children = null,
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [activeAnchorId, setActiveAnchorId] = useState(null)
  const [remoteGroups, setRemoteGroups] = useState(null)
  const switcherRef = useRef(null)
  const triggerRef = useRef(null)
  const searchRef = useRef(null)
  const listRef = useRef(null)

  useEffect(() => {
    setOpen(false)
    setSearch('')
    setActiveAnchorId(anchors[0]?.id || null)
  }, [slug, activeTab])

  useEffect(() => {
    if (!open || remoteGroups) return undefined
    let alive = true
    apiGet('/groups')
      .then((data) => {
        if (alive && Array.isArray(data?.items)) {
          setRemoteGroups(data.items)
        }
      })
      .catch(() => {
        /* Fallback to canonical WORKING_GROUPS list when offline/loading. */
      })
    return () => {
      alive = false
    }
  }, [open, remoteGroups])

  useEffect(() => {
    if (!open) return undefined
    setActiveIndex(0)
    requestAnimationFrame(() => searchRef.current?.focus())

    const onPointerDown = (event) => {
      if (!switcherRef.current?.contains(event.target)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const anchorIdsKey = anchors.map((item) => item.id).join(',')
  useEffect(() => {
    if (
      activeTab !== 'overview' ||
      !anchors.length ||
      typeof IntersectionObserver === 'undefined'
    ) {
      setActiveAnchorId(null)
      return undefined
    }
    const targets = anchors
      .map((item) => document.getElementById(item.id))
      .filter(Boolean)
    if (!targets.length) {
      setActiveAnchorId(anchors[0]?.id || null)
      return undefined
    }
    setActiveAnchorId((current) =>
      anchors.some((item) => item.id === current) ? current : targets[0].id,
    )
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]?.target?.id) {
          setActiveAnchorId(visible[0].target.id)
        }
      },
      { rootMargin: '-15% 0px -65% 0px', threshold: 0 },
    )
    for (const target of targets) observer.observe(target)
    return () => observer.disconnect()
  }, [activeTab, anchorIdsKey, slug])

  const catalog = useMemo(() => {
    const source = remoteGroups || WORKING_GROUPS
    return source
      .filter(
        (item) => !OPERATIONAL_GROUP_SLUGS.has(item.slug) || item.slug === slug,
      )
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [remoteGroups, slug])

  const { rest, flatOptions } = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase()
    const matches = catalog.filter((item) => {
      if (!needle) return true
      const topicLabel = workingGroupTopic(item.slug)?.label || ''
      return [item.name, item.slug, topicLabel]
        .join(' ')
        .toLocaleLowerCase()
        .includes(needle)
    })
    return {
      rest: matches,
      flatOptions: matches,
    }
  }, [catalog, search])

  useEffect(() => {
    setActiveIndex(0)
  }, [search])

  useEffect(() => {
    if (!open) return
    const active = flatOptions[activeIndex]
    if (!active) return
    const node = listRef.current?.querySelector(
      `#wg-switcher-opt-${CSS.escape(active.slug)}`,
    )
    node?.scrollIntoView?.({ block: 'nearest' })
  }, [open, activeIndex, flatOptions])

  const currentName =
    group?.name || (slug ? workingGroupLabel(slug) : 'Working groups')
  const CurrentIcon = workingGroupIcon(slug)

  const handleSelect = (targetSlug) => {
    setOpen(false)
    setSearch('')
    const destination =
      activeTab === 'workspace'
        ? `/workspace/${targetSlug}`
        : `/groups/${targetSlug}`
    navigate(destination)
  }

  const handleSwitcherKeyDown = (event) => {
    if (!flatOptions.length) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => (index + 1) % flatOptions.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex(
        (index) => (index - 1 + flatOptions.length) % flatOptions.length,
      )
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(flatOptions.length - 1)
    } else if (event.key === 'Enter') {
      const selected = flatOptions[activeIndex]
      if (selected) {
        event.preventDefault()
        handleSelect(selected.slug)
      }
    }
  }

  const indexBySlug = new Map(flatOptions.map((item, idx) => [item.slug, idx]))

  const renderGroupOption = (item) => {
    const Icon = workingGroupIcon(item.slug)
    const topicLabel = workingGroupTopic(item.slug)?.label
    const isCurrent = item.slug === slug
    const optionIndex = indexBySlug.get(item.slug) ?? -1
    const isActive = optionIndex === activeIndex
    return (
      <button
        key={item.slug}
        id={`wg-switcher-opt-${item.slug}`}
        type="button"
        role="option"
        aria-selected={isActive}
        className="wgSwitcherOption"
        data-current={isCurrent || undefined}
        data-active={isActive || undefined}
        onMouseEnter={() => optionIndex >= 0 && setActiveIndex(optionIndex)}
        onClick={() => handleSelect(item.slug)}
      >
        <span className="wgSwitcherOptionIcon" aria-hidden>
          <Icon size={16} strokeWidth={1.75} />
        </span>
        <span className="wgSwitcherOptionCopy">
          <span className="wgSwitcherOptionName">{item.name}</span>
          {topicLabel && (
            <span className="wgSwitcherOptionMeta">{topicLabel}</span>
          )}
        </span>
        {isCurrent && (
          <Check
            size={16}
            strokeWidth={2}
            className="wgSwitcherCheck"
            aria-hidden
          />
        )}
      </button>
    )
  }

  const activeOption = flatOptions[activeIndex]

  return (
    <>
      <div className="wgSpaceBar">
        <div className="wgSpaceTop">
          <BackLink href={backHref}>{backLabel}</BackLink>

          {slug && (
            <div className="wgSpaceActions">
              <div className="wgSwitcher" ref={switcherRef}>
                <button
                  ref={triggerRef}
                  type="button"
                  className="wgSwitcherTrigger"
                  aria-expanded={open}
                  aria-haspopup="dialog"
                  aria-controls="wg-switcher-panel"
                  onClick={() => setOpen((current) => !current)}
                >
                  <CurrentIcon
                    size={16}
                    strokeWidth={1.75}
                    className="wgSwitcherTriggerIcon"
                    aria-hidden
                  />
                  <span className="wgSwitcherTriggerLabel">{currentName}</span>
                  <span className="wgSwitcherShort">Switch group</span>
                  <ChevronDown
                    size={16}
                    strokeWidth={1.75}
                    className="wgSwitcherChevron"
                    data-open={open || undefined}
                    aria-hidden
                  />
                </button>

                {open && (
                  <div
                    id="wg-switcher-panel"
                    className="wgSwitcherPanel"
                    role="dialog"
                    aria-label="Switch working group"
                    onKeyDown={handleSwitcherKeyDown}
                  >
                    <div className="wgSwitcherSearch">
                      <Search size={16} strokeWidth={1.75} aria-hidden />
                      <input
                        ref={searchRef}
                        type="search"
                        className="wgSwitcherInput"
                        placeholder="Jump to a working group…"
                        aria-label="Filter working groups"
                        aria-activedescendant={
                          activeOption
                            ? `wg-switcher-opt-${activeOption.slug}`
                            : undefined
                        }
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                      />
                    </div>
                    <div
                      ref={listRef}
                      className="wgSwitcherList"
                      role="listbox"
                      aria-label="Working groups"
                    >
                      {rest.length > 0 && (
                        <div className="wgSwitcherGroup">
                          {rest.map(renderGroupOption)}
                        </div>
                      )}
                      {rest.length === 0 && (
                        <p className="wgSwitcherEmpty">No matching groups</p>
                      )}
                    </div>
                    <div className="wgSwitcherFoot">
                      <A
                        href="/groups"
                        className="wgSwitcherAllLink"
                        onClick={() => setOpen(false)}
                      >
                        All working groups
                        <ArrowRight size={15} strokeWidth={1.75} aria-hidden />
                      </A>
                      <A
                        href="/groups/teams"
                        className="wgSwitcherAllLink"
                        onClick={() => setOpen(false)}
                      >
                        Operational teams
                        <ArrowRight size={15} strokeWidth={1.75} aria-hidden />
                      </A>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {children}

      {slug && activeTab !== 'taskforce' && (
        <div className="wgSpaceTabsRow">
          <nav className="wgSpaceTabs" aria-label="Working group space">
            <A
              href={`/groups/${slug}`}
              className="wgSpaceTab"
              aria-current={activeTab === 'overview' ? 'page' : undefined}
            >
              <Compass size={16} strokeWidth={1.75} aria-hidden />
              <span>Overview</span>
            </A>
            <A
              href={`/workspace/${slug}`}
              className="wgSpaceTab"
              aria-current={activeTab === 'workspace' ? 'page' : undefined}
            >
              {unlocked ? (
                <CircleCheck size={16} strokeWidth={1.75} aria-hidden />
              ) : (
                <Lock size={16} strokeWidth={1.75} aria-hidden />
              )}
              <span>Member workspace</span>
              {unlocked && <span className="wgSpaceTabState">Unlocked</span>}
            </A>
          </nav>

          {anchors.length > 0 && (
            <>
              <select
                className="input wgJump"
                aria-label="Jump to section"
                value=""
                onChange={(event) => {
                  document
                    .getElementById(event.target.value)
                    ?.scrollIntoView({ block: 'start' })
                }}
              >
                <option disabled value="">
                  Jump to section
                </option>
                {anchors.map((anchor) => (
                  <option key={anchor.id} value={anchor.id}>
                    {anchor.label}
                    {anchor.count ? ' (' + anchor.count + ')' : ''}
                  </option>
                ))}
              </select>
              <nav className="wgSpaceAnchors" aria-label="Jump to section">
                {anchors.map((anchor) => {
                  const isActive = activeAnchorId === anchor.id
                  return (
                    <a
                      key={anchor.id}
                      href={`#${anchor.id}`}
                      className="wgSpaceAnchor"
                      data-active={isActive || undefined}
                      aria-current={isActive ? 'location' : undefined}
                    >
                      <span>{anchor.label}</span>
                      {typeof anchor.count === 'number' && anchor.count > 0 && (
                        <span className="wgSpaceAnchorCount">
                          {anchor.count}
                        </span>
                      )}
                    </a>
                  )
                })}
              </nav>
            </>
          )}
        </div>
      )}
    </>
  )
}
