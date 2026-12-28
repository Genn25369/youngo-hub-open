/**
 * Names for usage totals. The browser sends one of these keys, never the page
 * address, and the server rejects anything else. That keeps slugs, search
 * words and invitation codes out of the totals.
 *
 * Add a row when a route is added to src/App.jsx; tests/usage.test.js checks.
 */
const PAGES = [
  [/^\/$/, 'home', 'Home'],
  [/^\/onboarding\/course$/, 'course', 'Membership course'],
  [/^\/onboarding$/, 'onboarding', 'Getting started'],
  [/^\/calendar\/.+/, 'event', 'Event page'],
  [/^\/calendar/, 'calendar', 'Calendar'],
  [/^\/groups\/teams\/?$/, 'teams', 'Teams'],
  [/^\/groups\/[^/]+\/[^/]+$/, 'task-force', 'Task force page'],
  [/^\/groups\/.+/, 'group', 'Working group page'],
  [/^\/groups/, 'groups', 'Working groups'],
  [/^\/workspace\/.+/, 'workspace', 'Working group workspace'],
  [/^\/opportunities/, 'opportunities', 'Opportunities'],
  [/^\/directory\/people$/, 'people', 'Member directory'],
  [/^\/directory/, 'directory', 'Directory'],
  [/^\/negotiations\/.+/, 'negotiation', 'Negotiation track'],
  [/^\/negotiations$/, 'negotiations', 'Negotiations'],
  [
    /^\/submissions\/(?:new|amendments\/new)$/,
    'submission-form',
    'Submission form',
  ],
  [/^\/submissions\/workspace/, 'submission-workspace', 'Submission workspace'],
  [/^\/submissions\/.+/, 'submission', 'Submission page'],
  [/^\/submissions/, 'submissions', 'Submissions'],
  [/^\/council\/.+/, 'decision', 'Decision page'],
  [/^\/council/, 'council', 'Council decisions'],
  [/^\/coys\/.+/, 'coy', 'COY page'],
  [/^\/coys/, 'coys', 'COYs'],
  [/^\/gys/, 'gys', 'Global Youth Statement'],
  [/^\/search/, 'search', 'Search'],
  [/^\/library$/, 'library', 'Library'],
  [/^\/policies\/[^/]+\/?$/, 'policy', 'Policy page'],
  [/^\/policies\/?$/, 'policies', 'Policies'],
  [/^\/policy-news$/, 'policy-news', 'Policy news'],
  [/^\/resources\/issues$/, 'resource-issues', 'Resource issues'],
  [/^\/resources$/, 'resources', 'Resources'],
  [/^\/platform/, 'platform', 'Platform and partnerships'],
  [/^\/work$/, 'work', 'Work and follow-up'],
  [/^\/action-points$/, 'action-points', 'Action points'],
  [/^\/meetings$/, 'meetings', 'Meetings'],
  [/^\/2026$/, 'stocktake-2026', '2026 stocktake'],
  [/^\/notifications$/, 'notifications', 'Notifications'],
  [/^\/profile$/, 'profile', 'Profile'],
  [/^\/role$/, 'role', 'My role'],
  [/^\/mandate$/, 'mandate', 'Mandate tasks'],
  [/^\/account\/agent$/, 'agent', 'Agent connection'],
  [/^\/feedback$/, 'feedback', 'My feedback'],
  [/^\/help$/, 'help', 'Help'],
  [/^\/privacy$/, 'privacy', 'Privacy notice'],
  [/^\/membership\/appeal$/, 'appeal', 'Membership appeal'],
  [/^\/recognition$/, 'recognition', 'Contribution points (retired)'],
  [/^\/ngo(?:\/accept)?$/, 'ngo', 'Organisation portal'],
  [/^\/cp(?:\/.+)?$/, 'contact-point', 'Contact Point workspace'],
  [/^\/focal$/, 'focal', 'Focal Point workspace'],
  [/^\/gct\/selections$/, 'selections', 'Selections'],
  [/^\/mail$/, 'mail', 'Mail Desk'],
  [/^\/team\/membership/, 'membership-team', 'Membership Team workspace'],
  [/^\/team\/gys$/, 'gys-team', 'GYS Policy Team workspace'],
  [/^\/staff\//, 'staff', 'Staff pages'],
  [/^\/admin/, 'admin', 'Admin pages'],
]

export const NOT_FOUND_PAGE = 'not-found'

// These addresses only send people on to another page, which is counted itself.
const REDIRECTS = [/^\/intelligence$/, /^\/platform\/people$/]

export const PAGE_LABELS = Object.fromEntries([
  ...PAGES.map(([, key, label]) => [key, label]),
  [NOT_FOUND_PAGE, 'Page not found'],
])

/** The usage key for an address, or null when the address only redirects. */
export function pageKey(path) {
  if (REDIRECTS.some((pattern) => pattern.test(path))) return null
  return PAGES.find(([pattern]) => pattern.test(path))?.[1] || NOT_FOUND_PAGE
}

const ACTIONS = {
  'POST /auth/login': 'Sign in',
  'POST /auth/logout': 'Sign out',
  'POST /auth/register': 'Sign up',
  'POST /auth/change-password': 'Change password',
  'POST /auth/forgot-password': 'Ask for a password reset',
  'POST /auth/reset-password': 'Set a new password',
  'POST /member/course/submit': 'Submit the membership course',
  'POST /member/workspace/:wg/join': 'Join a working group',
  'POST /member/workspace/:wg/onboard': 'Finish working group onboarding',
  'PATCH /member/wg-interests': 'Change working group interests',
  'POST /member/taskforces/:key/join': 'Join a taskforce',
  'POST /member/taskforces/:key/leave': 'Leave a taskforce',
  'PATCH /member/profile': 'Edit profile',
  'POST /member/feedback': 'Send feedback',
  'POST /member/notifications/read': 'Mark notifications as read',
  'POST /member/notifications/:id/archive': 'Archive a notification',
  'PATCH /member/notifications/preferences': 'Change notification settings',
  'POST /member/notifications/verify-email/request': 'Ask to verify email',
  'POST /member/cp-calls/slots/:id/book': 'Book a Contact Point call',
  'POST /member/ngo/requests': 'Write an organisation request',
  'POST /member/ngo/requests/:id/submit': 'Send an organisation request',
  'POST /member/ngo/opportunities': 'Post an opportunity',
  'POST /member/roles': 'Claim a role',
  'POST /member/meetings': 'Add a meeting',
  'POST /intelligence/query': 'Ask Hub search',
  'POST /push/subscribe': 'Turn on device alerts',
  'POST /push/unsubscribe': 'Turn off device alerts',
  'POST /gys/signup': 'Sign the Global Youth Statement',
  'PUT /negotiations/:slug/follow': 'Follow a negotiation',
  'DELETE /negotiations/:slug/follow': 'Unfollow a negotiation',
}

/** A readable name for an action, falling back to its method and route. */
export function actionLabel(name) {
  return ACTIONS[name] || name
}

export const ACTION_NAMES = Object.keys(ACTIONS)
