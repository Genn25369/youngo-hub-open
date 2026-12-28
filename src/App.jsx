import { Shell } from './components/Shell.jsx'
import { ErrorBoundary } from './components/ErrorBoundary.jsx'
import { SnowyLobster } from './components/ChristmasLayer.jsx'
import { useChristmas } from './lib/season.js'
import { AccessGate } from './components/AccessGate.jsx'
import { AccountProvider, useAccount } from './lib/accountContext.jsx'
import { usePath, navigate, replace } from './lib/router.js'
import { useUsage } from './lib/usage.js'
import { lazy, Suspense, useEffect } from 'react'
import { A, Empty, Skeletons, PageHeader } from './components/ui.jsx'
import { TbCompass as Compass, TbLock as Lock } from 'react-icons/tb'
import { Privacy } from './pages/Privacy.jsx'
import { canManageGys } from '../shared/gysPage.js'

const lazyPage = (loader, name) =>
  lazy(() => loader().then((module) => ({ default: module[name] })))
const Home = lazyPage(() => import('./pages/Home.jsx'), 'Home')
const MyFeedbackPage = lazyPage(
  () => import('./pages/MyFeedbackPage.jsx'),
  'MyFeedbackPage',
)
const PolicyNews = lazyPage(
  () => import('./pages/PolicyNews.jsx'),
  'PolicyNews',
)
const Calendar = lazyPage(() => import('./pages/Calendar.jsx'), 'Calendar')
const Submissions = lazyPage(
  () => import('./pages/Submissions.jsx'),
  'Submissions',
)
const Council = lazyPage(
  () => import('./features/platform/Platform.tsx'),
  'Decisions',
)
const Platform = lazyPage(
  () => import('./features/platform/Platform.tsx'),
  'Platform',
)
const ActionPoints = lazyPage(
  () => import('./pages/ActionPoints.jsx'),
  'ActionPoints',
)
const Work = lazyPage(() => import('./features/platform/Platform.tsx'), 'Work')
const Coys = lazyPage(() => import('./pages/Coys.jsx'), 'Coys')
const Groups = lazyPage(() => import('./pages/Groups.jsx'), 'Groups')
const Members = lazyPage(() => import('./pages/Directory.jsx'), 'Members')
const MembershipLifecycle = lazyPage(
  () => import('./features/platform/MembershipLifecycle.tsx'),
  'MembershipLifecycle',
)
const Directory = lazyPage(() => import('./pages/Directory.jsx'), 'Directory')
const Search = lazyPage(() => import('./pages/Search.jsx'), 'Search')
const Statement = lazyPage(() => import('./pages/Statement.jsx'), 'Statement')
const Opportunities = lazyPage(
  () => import('./pages/Opportunities.jsx'),
  'Opportunities',
)
const EventDetail = lazyPage(
  () => import('./pages/EventDetail.jsx'),
  'EventDetail',
)
const SubmissionDetail = lazyPage(
  () => import('./pages/SubmissionDetail.jsx'),
  'SubmissionDetail',
)
const SubmissionProposal = lazyPage(
  () => import('./pages/SubmissionProposal.jsx'),
  'SubmissionProposal',
)
const AmendmentProposal = lazyPage(
  () => import('./pages/AmendmentProposal.jsx'),
  'AmendmentProposal',
)
const SubmissionWorkspace = lazyPage(
  () => import('./pages/SubmissionWorkspace.jsx'),
  'SubmissionWorkspace',
)
const Negotiations = lazyPage(
  () => import('./pages/Negotiations.jsx'),
  'Negotiations',
)
const NegotiationDetail = lazyPage(
  () => import('./pages/NegotiationDetail.jsx'),
  'NegotiationDetail',
)
const DecisionDetail = lazyPage(
  () => import('./features/platform/DecisionPage.tsx'),
  'DecisionPage',
)
const CoyDetail = lazyPage(() => import('./pages/CoyDetail.jsx'), 'CoyDetail')
const GroupDetail = lazyPage(
  () => import('./pages/GroupDetail.jsx'),
  'GroupDetail',
)
const TaskForce = lazyPage(() => import('./pages/TaskForce.jsx'), 'TaskForce')
const Onboarding = lazyPage(
  () => import('./pages/Onboarding.jsx'),
  'Onboarding',
)
const Course = lazyPage(() => import('./pages/Course.jsx'), 'Course')
const Library = lazyPage(() => import('./pages/Library.jsx'), 'Library')
const Policies = lazyPage(() => import('./pages/Policies.jsx'), 'Policies')
const PolicyPage = lazyPage(
  () => import('./pages/PolicyPage.jsx'),
  'PolicyPage',
)
const ResourceIssues = lazyPage(
  () => import('./pages/ResourceIssues.jsx'),
  'ResourceIssues',
)
const Resources = lazyPage(() => import('./pages/Resources.jsx'), 'Resources')
const Workspace = lazyPage(() => import('./pages/Workspace.jsx'), 'Workspace')
const CpManage = lazyPage(() => import('./pages/CpManage.jsx'), 'CpManage')
const StaffSessions = lazyPage(
  () => import('./pages/StaffSessions.jsx'),
  'StaffSessions',
)
const NgoPortal = lazyPage(() => import('./pages/NgoPortal.jsx'), 'NgoPortal')
const Admin = lazyPage(() => import('./pages/Admin.jsx'), 'Admin')
const CpOverview = lazyPage(
  () => import('./pages/CpOverview.jsx'),
  'CpOverview',
)
const FocalPoint = lazyPage(
  () => import('./pages/FocalPoint.jsx'),
  'FocalPoint',
)
const MembershipTeam = lazyPage(
  () => import('./pages/MembershipTeam.jsx'),
  'MembershipTeam',
)
const AdminTaskforces = lazyPage(
  () => import('./pages/AdminTaskforces.jsx'),
  'AdminTaskforces',
)
const AdminUsage = lazyPage(
  () => import('./pages/AdminUsage.jsx'),
  'AdminUsage',
)
const VerifiedMembers = lazyPage(
  () => import('./pages/VerifiedMembers.jsx'),
  'VerifiedMembers',
)
const MembershipAppeal = lazyPage(
  () => import('./pages/MembershipAppeal.jsx'),
  'MembershipAppeal',
)
const GysPolicyTeam = lazyPage(
  () => import('./pages/GysPolicyTeam.jsx'),
  'GysPolicyTeam',
)
const ContentWorkspace = lazyPage(
  () => import('./pages/ContentWorkspace.jsx'),
  'ContentWorkspace',
)
const Profile = lazyPage(() => import('./pages/Profile.jsx'), 'Profile')
const AgentConnect = lazyPage(
  () => import('./pages/AgentConnect.jsx'),
  'AgentConnect',
)
const MailDesk = lazyPage(() => import('./pages/MailDesk.jsx'), 'MailDesk')
const ReviewQueue = lazyPage(
  () => import('./pages/ReviewQueue.jsx'),
  'ReviewQueue',
)
const Help = lazyPage(() => import('./pages/Help.jsx'), 'Help')
const Notifications = lazyPage(
  () => import('./pages/Notifications.jsx'),
  'Notifications',
)
const MyRole = lazyPage(() => import('./pages/MyRole.jsx'), 'MyRole')
const MandateTasks = lazyPage(
  () => import('./pages/MandateJoin.jsx'),
  'MandateTasks',
)
const Stocktake2026 = lazyPage(
  () => import('./pages/Stocktake2026.jsx'),
  'Stocktake2026',
)
const Meetings = lazyPage(() => import('./pages/Meetings.jsx'), 'Meetings')
const SelectionDesk = lazyPage(
  () => import('./pages/SelectionDesk.jsx'),
  'SelectionDesk',
)

// These pages remain available while the membership course is incomplete.
const PRE_VERIFY = [
  /^\/onboarding/,
  /^\/library/,
  /^\/policies(?:\/|$)/,
  /^\/resources/,
  /^\/policy-news$/,
  /^\/recognition/,
  /^\/privacy/,
  /^\/help/,
  /^\/feedback$/,
  /^\/about/,
  /^\/account\/agent$/,
  /^\/membership\/appeal/,
  /^\/mandate$/,
  /^\/2026$/,
]

const ROUTES = [
  [/^\/platform\/people$/, PeopleRedirect],
  [/^\/platform(?:\/(partnerships))?$/, Platform],
  [/^\/work$/, Work],
  [/^\/action-points$/, ActionPoints],
  [/^\/onboarding\/course$/, Course],
  [/^\/onboarding$/, Onboarding],
  [/^\/library$/, Library],
  [/^\/policies\/?$/, Policies],
  [/^\/policies\/([^/]+)\/?$/, PolicyPage],
  [/^\/resources$/, Resources],
  [/^\/policy-news$/, PolicyNews],
  [/^\/resources\/issues$/, ResourceIssues],
  [/^\/privacy$/, Privacy],
  [/^\/workspace\/(.+)$/, Workspace],
  [/^\/focal$/, FocalPoint],
  [/^\/cp$/, CpOverview],
  [/^\/cp\/(.+)$/, CpManage],
  [/^\/team\/membership$/, MembershipTeam],
  [/^\/team\/membership\/renewals$/, MembershipLifecycle],
  [/^\/team\/membership\/verified-list$/, VerifiedMembers],
  [/^\/team\/gys$/, GysPolicyTeam],
  [/^\/staff\/points$/, RetiredPoints],
  [/^\/staff\/content$/, ContentWorkspace],
  [/^\/staff\/sessions$/, StaffSessions],
  [/^\/staff\/review(?:\/(opportunities|requests))?$/, ReviewQueue],
  [/^\/recognition$/, RetiredPoints],
  [/^\/help$/, Help],
  [/^\/feedback$/, MyFeedbackPage],
  [/^\/notifications$/, Notifications],
  [/^\/intelligence$/, SearchRedirect],
  [/^\/profile$/, Profile],
  [/^\/role$/, MyRole],
  [/^\/mandate$/, MandateTasks],
  [/^\/2026$/, Stocktake2026],
  [/^\/meetings$/, Meetings],
  [/^\/gct\/selections$/, SelectionDesk],
  [/^\/account\/agent$/, AgentConnect],
  [/^\/mail$/, MailDesk],
  [/^\/ngo\/accept$/, NgoPortal],
  [/^\/ngo$/, NgoPortal],
  [/^\/admin$/, Admin],
  [/^\/admin\/taskforces$/, AdminTaskforces],
  [/^\/admin\/usage$/, AdminUsage],
  [/^\/membership\/appeal$/, MembershipAppeal],
  [/^\/$/, Home],
  [/^\/calendar\/(.+)$/, EventDetail],
  [/^\/calendar/, Calendar],
  [/^\/negotiations\/(.+)$/, NegotiationDetail],
  [/^\/negotiations$/, Negotiations],
  [/^\/submissions\/new$/, SubmissionProposal],
  [/^\/submissions\/amendments\/new$/, AmendmentProposal],
  [/^\/submissions\/workspace\/(.+)$/, SubmissionWorkspace],
  [/^\/submissions\/workspace$/, SubmissionWorkspace],
  [/^\/submissions\/(.+)$/, SubmissionDetail],
  [/^\/submissions/, Submissions],
  [/^\/council\/(.+)$/, DecisionDetail],
  [/^\/council/, Council],
  [/^\/coys\/(.+)$/, CoyDetail],
  [/^\/coys/, Coys],
  [/^\/groups\/teams\/?$/, Groups],
  [/^\/groups\/([^/]+)\/([^/]+)$/, TaskForce],
  [/^\/groups\/(.+)$/, GroupDetail],
  [/^\/groups/, Groups],
  [/^\/opportunities/, Opportunities],
  [/^\/directory\/people$/, Members],
  [/^\/directory/, Directory],
  [/^\/gys/, Statement],
  [/^\/search/, Search],
]

function routeFor(path) {
  const match = ROUTES.find(([pattern]) => pattern.test(path))
  if (!match) return { Page: NotFound, slug: null, extra: null }
  const captured = path.match(match[0])
  return {
    Page: match[1],
    slug: captured?.[1] ?? null,
    extra: captured?.[2] ?? null,
  }
}

function NotFound() {
  const { account } = useAccount()
  const christmas = useChristmas() === 'on' && Boolean(account)
  return (
    <div>
      <PageHeader title="Page not found" />
      <Empty
        icon={Compass}
        art={christmas && <SnowyLobster />}
        body={`${christmas ? 'This page is lost in the snow. ' : ''}The link may be old or mistyped.`}
        cta={
          <div className="rowGap">
            <A className="btn btn-primary" href="/">
              Go to Home
            </A>
            <A className="btn btn-secondary" href="/search">
              Search the Hub
            </A>
          </div>
        }
      />
    </div>
  )
}

function RetiredPoints() {
  return (
    <div className="stack">
      <h1>Contribution points have been retired</h1>
      <p>
        Track responsibilities, decisions and completed work in the operational
        workspace. Existing award records are retained for the audit trail.
      </p>
      <a className="btn btn-primary" href="/work">
        Open work and follow-up
      </a>
    </div>
  )
}

function PeopleRedirect() {
  const { account } = useAccount()
  const membershipTeam = (
    account?.access?.teamRoles ||
    account?.teamRoles ||
    []
  ).includes('membership_team')
  useEffect(() => {
    replace(membershipTeam ? '/team/membership/renewals' : '/directory/people')
  }, [membershipTeam])
  return <Skeletons n={2} />
}

function SearchRedirect() {
  useEffect(() => {
    navigate('/search')
  }, [])
  return <Skeletons n={2} />
}

function Locked({
  title = 'Complete your membership course',
  body = 'Your account is registered. Pass the short membership course to use the rest of the Hub.',
  course = false,
  courseHref = '/onboarding/course',
}) {
  return (
    <div>
      <PageHeader icon={Lock} title={title} />
      <Empty
        body={body}
        cta={
          course ? (
            <A className="btn btn-primary" href={courseHref}>
              Start course
            </A>
          ) : undefined
        }
      />
    </div>
  )
}

function isPreVerify(path) {
  return PRE_VERIFY.some((re) => re.test(path))
}

function AppRoutes() {
  const path = usePath()
  const { account } = useAccount()
  const { Page, slug, extra } = routeFor(path)

  const verified = Boolean(account?.isVerified)

  useUsage(path, account?.id)

  useEffect(() => {
    // Send new, unverified accounts from the home route to onboarding.
    if (account && !verified && path === '/') {
      navigate('/onboarding')
    }
  }, [account, verified, path])

  if (account && !verified && !isPreVerify(path)) {
    return (
      <Shell>
        <Locked course />
      </Shell>
    )
  }

  if (
    path.startsWith('/staff/review') &&
    account?.role !== 'admin' &&
    !account?.access?.teamRoles?.includes('membership_team')
  ) {
    return (
      <Shell>
        <Locked
          title="Review team only"
          body="Feedback and posting review are available to admins and the Membership Team."
        />
      </Shell>
    )
  }

  // Route guards improve the interface; the API still enforces every permission.
  if (path.startsWith('/admin') && account && account.role !== 'admin') {
    return (
      <Shell>
        <Locked
          title="Admin only"
          body="This workspace requires platform administration access."
        />
      </Shell>
    )
  }
  if (
    path.startsWith('/staff/sessions') &&
    account &&
    account.role !== 'admin' &&
    !(account.access?.capabilities || []).includes('content.publish')
  ) {
    return (
      <Shell>
        <Locked
          title="Staff only"
          body="Session requests are reviewed by admins and website publishers."
        />
      </Shell>
    )
  }
  if (path.startsWith('/staff/content') && account) {
    const capabilities = account.access?.capabilities || []
    if (
      !capabilities.includes('content.draft') &&
      !capabilities.includes('content.review')
    ) {
      return (
        <Shell>
          <Locked
            title="Website permission required"
            body="Ask a platform administrator to record your approved website drafting or publishing access."
          />
        </Shell>
      )
    }
  }
  if (
    path.startsWith('/focal') &&
    account &&
    !['admin', 'focal_point'].includes(account.role)
  ) {
    return (
      <Shell>
        <Locked
          title="Focal Points only"
          body="This workspace is for constituency Focal Points and admins."
        />
      </Shell>
    )
  }
  // The NGO portal needs an organisation context, including for administrators.
  if (
    path.startsWith('/ngo') &&
    account &&
    account.role !== 'ngo_admin' &&
    !account.access?.ngo
  ) {
    // Any signed-in account may open an invitation before it has an NGO seat.
    if (!path.startsWith('/ngo/accept')) {
      return (
        <Shell>
          <Locked
            title="NGO access required"
            body="An approved organisation seat is required. You can also accept a seat invite."
          />
        </Shell>
      )
    }
  }
  if (path.startsWith('/cp/') && account && account.role !== 'admin') {
    const requestedWg = path.split('/')[2]
    const managesRequestedWg =
      account.access?.managedWgs?.includes(requestedWg) ||
      account.access?.sessionWgs?.includes(requestedWg) ||
      account.access?.wgAssignments?.some((item) => item.wgSlug === requestedWg)
    if (!managesRequestedWg) {
      return (
        <Shell>
          <Locked
            title="WG Contact Points only"
            body="A current Contact Point assignment for this working group is required."
          />
        </Shell>
      )
    }
  }
  const access = account?.access
  const hasCpWorkspace =
    account?.role === 'admin' ||
    account?.isWgContact ||
    access?.wgAssignments?.length > 0 ||
    access?.managedWgs?.length > 0
  if (path === '/cp' && account && access && !hasCpWorkspace) {
    return (
      <Shell>
        <Locked
          title="WG Contact Points only"
          body="A current Working Group Contact Point mandate must be recorded for your account."
        />
      </Shell>
    )
  }
  // The verified membership list is open to admins as well as the Membership
  // Team (the owner, 16 Dec 2026); the API enforces the same rule.
  if (
    path === '/team/membership/verified-list' &&
    account &&
    access &&
    account.role !== 'admin' &&
    !access.teamRoles?.includes('membership_team')
  ) {
    return (
      <Shell>
        <Locked
          title="Admins and Membership Team only"
          body="The verified membership list is visible to admins and the Membership Team."
        />
      </Shell>
    )
  }
  if (
    path.startsWith('/team/membership') &&
    path !== '/team/membership/verified-list' &&
    account &&
    access &&
    !access.teamRoles?.includes('membership_team')
  ) {
    return (
      <Shell>
        <Locked
          title="Membership Team only"
          body="Ask an admin to add this team responsibility to your account."
        />
      </Shell>
    )
  }
  if (
    path.startsWith('/team/gys') &&
    account &&
    access &&
    !canManageGys(account, access)
  ) {
    return (
      <Shell>
        <Locked
          title="GYS Policy Team only"
          body="Ask an admin to add this team responsibility to your account."
        />
      </Shell>
    )
  }

  return (
    <Shell>
      <ErrorBoundary resetKey={path}>
        <Suspense fallback={<Skeletons n={4} />}>
          <Page
            slug={slug && decodeURIComponent(slug)}
            extra={extra && decodeURIComponent(extra)}
          />
        </Suspense>
      </ErrorBoundary>
    </Shell>
  )
}

export default function App() {
  return (
    <AccessGate>
      {(account) => (
        <AccountProvider
          key={account?.id || 'anonymous'}
          initialAccount={account}
        >
          <AppRoutes />
        </AccountProvider>
      )}
    </AccessGate>
  )
}
