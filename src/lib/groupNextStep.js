/**
 * The one thing a member should do next on a working-group page.
 * `introductionComplete` comes from the server: it is true once the member has
 * read the group's introduction and accepted its rules.
 */
export function groupNextStep(group) {
  const workspace = `/workspace/${group.slug}`
  const form = group.join?.url
    ? { label: group.join.label || 'Open the join form', href: group.join.url }
    : null

  if (group.membershipDeclined) {
    return {
      done: false,
      title: 'Your membership was declined',
      body: 'This group’s Contact Points declined your membership. Message them on this page if you think this is a mistake.',
      primary: { label: 'Browse other groups', href: '/groups' },
      secondary: null,
    }
  }

  if (group.introductionComplete) {
    return {
      done: true,
      title: 'Your workspace is open',
      body: 'Find the group’s calls, channels and files there.',
      primary: { label: 'Open workspace', href: workspace },
      secondary: form,
    }
  }

  const introduction = { label: 'Start the introduction', href: workspace }
  if (form) {
    return {
      done: false,
      title: 'Join this group',
      body: 'Fill in the group’s form, then read its short introduction to open calls, channels and files.',
      primary: form,
      secondary: introduction,
    }
  }
  return {
    done: false,
    title: 'Join this group',
    body: 'Read a short introduction and accept the shared rules to open calls, channels and files.',
    primary: introduction,
    secondary: null,
  }
}
