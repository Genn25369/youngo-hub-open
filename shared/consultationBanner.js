// Hub consultation banner on the public site. "Join" appears only for a
// verified upcoming session; otherwise the banner points to the recap and the
// session archive. Add a session here (with verified: true) only once its
// date, time and link are confirmed.
export const HUB_CONSULTATION_SESSIONS = Object.freeze([
  {
    label: 'Session 1',
    startsAt: '2026-09-07T18:00:00Z',
    href: '/consultation',
    verified: true,
  },
  {
    label: 'Session 2',
    startsAt: '2026-09-08T08:00:00Z',
    href: '/consultation',
    verified: true,
  },
])

export function nextVerifiedSession(
  sessions = HUB_CONSULTATION_SESSIONS,
  now = Date.now(),
) {
  return (
    sessions
      .filter(
        (session) =>
          session.verified === true &&
          Number.isFinite(Date.parse(session.startsAt)) &&
          Date.parse(session.startsAt) > now,
      )
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0] ||
    null
  )
}

export function consultationBannerLinks(
  sessions = HUB_CONSULTATION_SESSIONS,
  now = Date.now(),
) {
  const next = nextVerifiedSession(sessions, now)
  const links = [{ href: '/consultation/recap', label: 'Read the recap' }]
  links.push(
    next
      ? { href: next.href, label: `Join ${next.label.toLowerCase()}` }
      : { href: '/consultation', label: 'Consultation archive' },
  )
  return { next, links }
}
