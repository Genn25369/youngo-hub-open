// Links shown on the Global Youth Statement pages (member /gys and public
// /about/gys). Add a new entry here and it appears on both; nothing else needs
// to change.
//
//   audiences: where it shows ('member' = /gys, 'public' = /about/gys)
//   publicGroup: on the public page, 'resources' sits in the links block near
//     the top and 'community' sits in its own "Join the community" section
//     after the process steps.
export const GYS_LINKS = [
  {
    id: 'whatsapp',
    label: 'Join the GYS community (WhatsApp)',
    href: 'https://chat.whatsapp.com/Example000000000000013',
    meta: 'GYS 2026 community group',
    audiences: ['member', 'public'],
    publicGroup: 'community',
  },
  {
    id: 'linktree',
    label: 'GYS Linktree',
    href: 'https://linktr.ee/youngo.policy',
    meta: 'YOUNGO Policy: statement, badge, 10 key priorities and more',
    audiences: ['member', 'public'],
    publicGroup: 'resources',
  },
  {
    id: 'statement-2026',
    label: 'GYS 2026 statement',
    href: 'https://gys-editions.emergent.host/#statement',
    meta: 'Read the statement online',
    audiences: ['member', 'public'],
    publicGroup: 'resources',
  },
]

export function gysLinksFor(audience, publicGroup) {
  return GYS_LINKS.filter(
    (link) =>
      link.audiences.includes(audience) &&
      (!publicGroup || link.publicGroup === publicGroup),
  )
}
