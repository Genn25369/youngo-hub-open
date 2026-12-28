import { navigationActive as isActive } from '../lib/pageSections.js'
import { useState, useEffect, useMemo, useRef } from 'react'
import { A } from './ui.jsx'
import { CommandPalette } from './CommandPalette.jsx'
import { Brand } from './Brand.jsx'
import { MemberAvatar } from './MemberAvatar.jsx'
import { usePath } from '../lib/router.js'
import { useAccount } from '../lib/accountContext.jsx'
import { shouldOfferAgentConnect } from '../lib/agentConnect.js'
import { shouldOfferMailDesk } from '../../shared/mailDesk.js'
import { AlertSetupNotice } from './AlertSetupNotice.jsx'
import { workingGroupLabel } from '../../shared/workingGroups.js'
import { NotificationBell } from './NotificationBell.jsx'
import { ThemeToggle } from './ThemeToggle.jsx'
import { ChristmasLights, ChristmasSnow } from './ChristmasLayer.jsx'
import { useChristmas } from '../lib/season.js'
import { usePageTitle } from '../lib/pageTitle.js'
import { FeedbackButton, FeedbackProvider } from './FeedbackButton.jsx'
import {
  TbHome as Home,
  TbCalendar as CalendarDays,
  TbFileText as FileText,
  TbWorld as Globe,
  TbGavel as Gavel,
  TbMapPin as MapPin,
  TbUsers as Users,
  TbSearch as Search,
  TbMenu2 as Menu,
  TbSchool as GraduationCap,
  TbLibrary as Library,
  TbBuilding as Building2,
  TbShield as Shield,
  TbBriefcase as Briefcase,
  TbClipboardCheck as ClipboardCheck,
  TbListCheck as ListCheck,
  TbTools as PenTool,
  TbSitemap as Network,
  TbAward as Award,
  TbTrophy as Trophy,
  TbUserCircle as UserCircle,
  TbFilePencil as FilePenLine,
  TbSpeakerphone as Megaphone,
  TbRosetteDiscountCheck as BadgeCheck,
  TbChevronRight as ChevronRight,
  TbHelpCircle as CircleHelp,
  TbWorldSearch as WorldSearch,
  TbKey as Key,
  TbMail as Mail,
  TbBooks as Books,
} from 'react-icons/tb'

// Home stands alone; browsing, people and shared work have distinct homes.
const SECTION = {
  home: '',
  now: 'Explore',
  act: 'Work & decisions',
  people: 'People & groups',
  mine: 'Your responsibilities',
}

export function Shell({ children }) {
  const path = usePath()
  const [sheet, setSheet] = useState(false)
  const menuButtonRef = useRef(null)
  const sheetRef = useRef(null)
  const { account } = useAccount()
  const christmas = useChristmas() === 'on' && Boolean(account)
  usePageTitle(path, Boolean(account))
  const access = account?.access || {
    teamRoles: account?.teamRoles || [],
    wgAssignments: [],
    manageAllWgs: account?.role === 'admin',
  }
  useEffect(() => {
    setSheet(false)
  }, [path])

  useEffect(() => {
    if (!sheet) return undefined
    const sheetElement = sheetRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusable = () =>
      Array.from(
        sheetElement?.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) || [],
      )

    focusable()[0]?.focus()

    const handleKeyboard = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setSheet(false)
        return
      }
      if (event.key !== 'Tab') return

      const controls = focusable()
      if (!controls.length) return
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', handleKeyboard)
    return () => {
      window.removeEventListener('keydown', handleKeyboard)
      document.body.style.overflow = previousOverflow
      menuButtonRef.current?.focus()
    }
  }, [sheet])

  const verified = Boolean(account?.isVerified)

  const nav = useMemo(() => {
    const isAdmin = account?.role === 'admin'
    const teamRoles = access.teamRoles || []
    const capabilities = access.capabilities || []

    const entries = [
      // Before the course is passed only these two are reachable.
      {
        section: SECTION.now,
        href: '/onboarding',
        label: 'Onboarding',
        icon: GraduationCap,
        when: !verified,
      },
      {
        section: SECTION.now,
        href: '/resources',
        label: 'Resources',
        icon: Library,
        when: !verified,
      },

      { section: SECTION.home, href: '/', label: 'Home', icon: Home },
      {
        section: SECTION.now,
        href: '/policy-news',
        label: 'Policy news',
        icon: WorldSearch,
      },
      {
        section: SECTION.now,
        href: '/calendar',
        label: 'Calendar',
        icon: CalendarDays,
      },
      {
        section: SECTION.now,
        href: '/coys',
        label: 'COY tracker',
        icon: MapPin,
      },
      {
        section: SECTION.now,
        href: '/opportunities',
        label: 'Opportunities',
        icon: Megaphone,
      },
      {
        section: SECTION.now,
        href: '/resources',
        label: 'Resources',
        icon: Library,
      },
      {
        // The policies library is open to every signed-in account, including
        // those still completing the membership course (see PRE_VERIFY).
        section: SECTION.now,
        href: '/policies',
        label: 'Policies',
        icon: Books,
        when: Boolean(account),
      },

      {
        section: SECTION.act,
        href: '/action-points',
        label: 'Action points',
        icon: ListCheck,
        when: verified,
      },
      {
        section: SECTION.act,
        href: '/work',
        label: 'Tasks',
        icon: ClipboardCheck,
      },
      {
        section: SECTION.act,
        href: '/role',
        label: 'My role',
        icon: BadgeCheck,
      },
      {
        section: SECTION.act,
        href: '/meetings',
        label: 'Meetings',
        icon: ClipboardCheck,
      },
      {
        section: SECTION.act,
        href: '/gct/selections',
        label: 'Selections',
        icon: Gavel,
      },
      {
        section: SECTION.act,
        href: '/council',
        label: 'Decisions',
        icon: Gavel,
      },
      {
        section: SECTION.act,
        href: '/negotiations',
        label: 'Negotiations',
        icon: WorldSearch,
        when: verified || path.startsWith('/negotiations'),
      },
      {
        section: SECTION.act,
        href: '/submissions',
        label: 'Policy & statements',
        icon: FileText,
      },
      {
        section: SECTION.act,
        href: '/gys',
        label: 'Global Youth Statement',
        icon: Globe,
      },
      {
        section: SECTION.people,
        href: '/groups',
        label: 'WGs',
        icon: Users,
      },
      {
        section: SECTION.people,
        href: '/directory/people',
        label: 'Directory',
        icon: UserCircle,
      },
      {
        section: SECTION.mine,
        href: '/platform/partnerships',
        label: 'Partnerships',
        icon: Building2,
        when: teamRoles.includes('partnerships'),
      },

      {
        section: SECTION.mine,
        href: '/cp',
        label: 'WG Contact Point',
        icon: Briefcase,
        when:
          account?.isWgContact ||
          access.wgAssignments?.length > 0 ||
          access.manageAllWgs,
      },
      ...(access.sessionWgs || [])
        .filter(
          (slug) => !access.manageAllWgs && !access.managedWgs?.includes(slug),
        )
        .map((slug) => ({
          section: SECTION.mine,
          href: `/cp/${slug}`,
          label: `${workingGroupLabel(slug)} sessions`,
          icon: CalendarDays,
          when: true,
        })),
      {
        section: SECTION.mine,
        href: '/account/agent',
        label: 'Connect an agent',
        icon: Key,
        when: shouldOfferAgentConnect(account),
      },
      {
        section: SECTION.mine,
        href: '/mail',
        label: 'Mail drafts',
        icon: Mail,
        when: shouldOfferMailDesk(account),
      },
      {
        section: SECTION.mine,
        href: '/team/membership',
        label: 'Membership Team',
        icon: ClipboardCheck,
        when: teamRoles.includes('membership_team'),
      },
      {
        section: SECTION.mine,
        href: '/team/membership/verified-list',
        label: 'Verified member list',
        icon: ListCheck,
        when: isAdmin && !teamRoles.includes('membership_team'),
      },
      {
        section: SECTION.mine,
        href: '/team/gys',
        label: 'GYS Policy Team',
        icon: PenTool,
        when: isAdmin || teamRoles.includes('gys_policy_team'),
      },
      {
        section: SECTION.mine,
        href: '/staff/content',
        label: 'Content studio',
        icon: FilePenLine,
        when:
          capabilities.includes('content.draft') ||
          capabilities.includes('content.review'),
      },
      {
        section: SECTION.mine,
        href: '/staff/sessions',
        label: 'Session requests',
        icon: CalendarDays,
        when: isAdmin || capabilities.includes('content.publish'),
      },
      {
        section: SECTION.mine,
        href: '/focal',
        label: 'Global Focal Point',
        icon: Network,
        when: isAdmin || account?.role === 'focal_point',
      },
      {
        section: SECTION.mine,
        href: '/ngo',
        label: 'NGO platform',
        icon: Building2,
        when: access.ngo || account?.role === 'ngo_admin',
      },
      {
        section: SECTION.mine,
        href: '/staff/review',
        label: 'Review queue',
        icon: ClipboardCheck,
        when: isAdmin || teamRoles.includes('membership_team'),
      },
      {
        section: SECTION.mine,
        href: '/admin',
        label: 'Admin',
        icon: Shield,
        when: isAdmin,
      },
    ]

    const seen = new Set()
    const sections = []
    for (const entry of entries) {
      // `when: undefined` means "any verified member"; the pre-course entries
      // above set it explicitly.
      const allowed = entry.when === undefined ? verified : Boolean(entry.when)
      if (!allowed || seen.has(entry.href)) continue
      seen.add(entry.href)
      const group = sections.find((s) => s.section === entry.section)
      const item = {
        href: entry.href,
        label: entry.label,
        icon: entry.icon,
      }
      if (group) group.items.push(item)
      else sections.push({ section: entry.section, items: [item] })
    }
    const order = [
      SECTION.home,
      SECTION.now,
      SECTION.people,
      SECTION.act,
      SECTION.mine,
    ]
    return sections.sort(
      (a, b) => order.indexOf(a.section) - order.indexOf(b.section),
    )
  }, [
    account,
    verified,
    access.ngo,
    access.manageAllWgs,
    access.teamRoles?.join(','),
    access.capabilities?.join(','),
    access.wgAssignments?.length,
    access.managedWgs,
    access.sessionWgs,
  ])

  // Signed-out visitors reach this shell through public negotiation evidence.
  const homeHref = verified || !account ? '/' : '/onboarding'

  const mobilePrimaryNav = !account
    ? [
        { href: '/', label: 'Home', icon: Home },
        { href: '/negotiations', label: 'Negotiations', icon: WorldSearch },
        { href: '/signin', label: 'Sign in', icon: UserCircle },
      ]
    : verified
      ? [
          { href: '/calendar', label: 'Calendar', icon: CalendarDays },
          {
            href: '/action-points',
            label: 'Action points',
            icon: ListCheck,
          },
          { href: '/', label: 'Home', icon: Home },
          { href: '/groups', label: 'WGs', icon: Users },
          { href: '/profile', label: 'Profile', icon: UserCircle },
        ]
      : [
          { href: '/onboarding', label: 'Onboarding', icon: GraduationCap },
          { href: '/resources', label: 'Resources', icon: Library },
        ]

  return (
    <FeedbackProvider scope="member">
      <div className="shell" data-season={christmas ? 'christmas' : undefined}>
        {christmas && <ChristmasSnow path={path} />}
        <a className="skipLink" href="#main-content">
          Skip to main content
        </a>
        <nav
          className="sidebar"
          aria-label="Primary"
          inert={sheet ? true : undefined}
          aria-hidden={sheet ? 'true' : undefined}
        >
          <div className="sidebarBrandRow">
            <A
              href={homeHref}
              className="wordmark"
              aria-label="YOUNGO Hub home"
            >
              <Brand christmas={christmas} />
            </A>
          </div>
          {verified && (
            <A href="/search" className="navItem sidebarSearch">
              <Search size={18} strokeWidth={1.75} aria-hidden />
              <span>Search the Hub</span>
            </A>
          )}
          {verified && <NotificationBell />}
          {nav.map((group) => (
            <div className="navGroup" key={group.section || 'home'}>
              {group.section && <p className="navSection">{group.section}</p>}
              {group.items.map(({ href, label, icon: Icon }) => (
                <A
                  key={href}
                  href={href}
                  className={`navItem ${isActive(path, href) ? 'active' : ''}`}
                  aria-current={isActive(path, href) ? 'page' : undefined}
                >
                  <Icon size={18} strokeWidth={1.75} aria-hidden />
                  {label}
                </A>
              ))}
            </div>
          ))}
          <div className="sidebarFooter">
            <ThemeToggle />
            {account && (
              <FeedbackButton
                variant="sidebar"
                className="navItem sidebarFeedback"
              />
            )}
            <A
              href="/help"
              className={`navItem sidebarHelpLink ${isActive(path, '/help') ? 'active' : ''}`}
              aria-current={isActive(path, '/help') ? 'page' : undefined}
            >
              <CircleHelp size={18} strokeWidth={1.75} aria-hidden />
              <span>Help</span>
            </A>
            {account && verified && (
              <A
                href="/profile"
                className={`accountChip ${isActive(path, '/profile') ? 'active' : ''}`}
                title={account.email}
                aria-current={isActive(path, '/profile') ? 'page' : undefined}
              >
                <span className="accountChipHeader">
                  <MemberAvatar person={account} size="sm" />
                  <span className="accountNameRow">
                    <span className="accountName">{account.name}</span>
                    <BadgeCheck
                      className="accountVerified"
                      size={16}
                      strokeWidth={2}
                      aria-label="Verified member"
                    />
                  </span>
                  <ChevronRight
                    className="accountChipArrow"
                    size={17}
                    strokeWidth={1.75}
                    aria-hidden
                  />
                </span>
                {account.role === 'admin' && (
                  <span className="metaMuted">Administrator</span>
                )}
                {account.role === 'focal_point' && (
                  <span className="metaMuted">Global Focal Point</span>
                )}
              </A>
            )}
            {account && !verified && (
              <div className="accountChip" title={account.email}>
                <span className="accountName">{account.name}</span>
                <span className="metaMuted">Pending course</span>
              </div>
            )}
          </div>
        </nav>
        {christmas && <ChristmasLights />}

        <div className="content">
          <header className="topbar">
            {christmas && <ChristmasLights across />}
            <A
              href={homeHref}
              className="wordmark"
              aria-label="YOUNGO Hub home"
            >
              <Brand christmas={christmas} />
            </A>
            <div className="rowGap">
              {verified && <NotificationBell variant="icon" />}
              {account && (
                <FeedbackButton variant="icon" className="topbarFeedback" />
              )}
              <button
                ref={menuButtonRef}
                type="button"
                className={`btn btn-ghost btn-sm mobileMenuButton ${sheet ? 'active' : ''}`}
                onClick={() => setSheet((open) => !open)}
                aria-label={
                  sheet ? 'Close navigation menu' : 'Open navigation menu'
                }
                aria-expanded={sheet}
                aria-controls="mobile-navigation"
              >
                <Menu size={21} strokeWidth={1.75} aria-hidden />
              </button>
            </div>
          </header>
          <main
            id="main-content"
            tabIndex="-1"
            inert={sheet ? true : undefined}
            aria-hidden={sheet ? 'true' : undefined}
          >
            {!account && (
              <div className="noticeBanner">
                <span className="noticeDot" />
                <div className="noticeCopy">
                  <p>Sign in to use the full Hub</p>
                </div>
                <A href="/signin" className="btn btn-primary btn-sm">
                  Sign in
                </A>
              </div>
            )}
            {account && !verified && (
              <div className="noticeBanner noticeBannerWarn">
                <span className="noticeDot" />
                <div className="noticeCopy">
                  <p>Complete the membership course to use the full Hub</p>
                </div>
                <A href="/onboarding/course" className="btn btn-primary btn-sm">
                  Course
                </A>
              </div>
            )}
            {verified && <AlertSetupNotice />}
            {children}
          </main>
        </div>

        {sheet && (
          <>
            <button
              type="button"
              className="sheetBackdrop"
              aria-label="Close navigation"
              onClick={() => setSheet(false)}
            />
            <div
              ref={sheetRef}
              className="sheet"
              id="mobile-navigation"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation menu"
            >
              <div className="sheetHeader">
                <ThemeToggle />
                {verified && (
                  <A
                    href="/search"
                    className="sheetSearch"
                    onClick={() => setSheet(false)}
                  >
                    <Search size={19} strokeWidth={1.75} aria-hidden />
                    <span>Search the Hub</span>
                  </A>
                )}
                {verified && (
                  <A
                    href="/profile"
                    className={`sheetAccount ${isActive(path, '/profile') ? 'active' : ''}`}
                    aria-current={
                      isActive(path, '/profile') ? 'page' : undefined
                    }
                    onClick={() => setSheet(false)}
                  >
                    <MemberAvatar person={account} size="sm" />
                    <span className="sheetAccountName">
                      {account?.name || 'Profile'}
                    </span>
                    <ChevronRight size={17} strokeWidth={1.75} aria-hidden />
                  </A>
                )}
              </div>
              <div className="sheetSections">
                {nav.map((group) => (
                  <section className="sheetSection" key={group.section}>
                    {group.section && (
                      <p className="navSection">{group.section}</p>
                    )}
                    <div className="sheetNavGrid">
                      {group.items.map(({ href, label, icon: Icon }) => (
                        <A
                          key={href}
                          href={href}
                          className={`navItem ${isActive(path, href) ? 'active' : ''}`}
                          aria-current={
                            isActive(path, href) ? 'page' : undefined
                          }
                          onClick={() => setSheet(false)}
                        >
                          <Icon size={18} strokeWidth={1.75} aria-hidden />
                          <span>{label}</span>
                        </A>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
              {account && (
                <div className="sheetUtilities" aria-label="Support">
                  <A
                    href="/help"
                    className="navItem"
                    aria-current={isActive(path, '/help') ? 'page' : undefined}
                    onClick={() => setSheet(false)}
                  >
                    <CircleHelp size={18} strokeWidth={1.75} aria-hidden />
                    <span>Help</span>
                  </A>
                </div>
              )}
            </div>
          </>
        )}

        <nav
          className={`mobileBottomNav ${verified ? '' : 'mobileBottomNavCompact'}`}
          aria-label="Quick navigation"
          inert={sheet ? true : undefined}
          aria-hidden={sheet ? 'true' : undefined}
        >
          {mobilePrimaryNav.map(({ href, label, mobileLabel, icon: Icon }) => (
            <A
              key={href}
              href={href}
              className={`mobileBottomItem ${isActive(path, href) ? 'active' : ''}`}
              aria-current={isActive(path, href) ? 'page' : undefined}
              aria-label={mobileLabel ? label : undefined}
            >
              <Icon size={20} strokeWidth={1.75} aria-hidden />
              <span>{mobileLabel || label}</span>
            </A>
          ))}
        </nav>

        <CommandPalette />
      </div>
    </FeedbackProvider>
  )
}
