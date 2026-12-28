/**
 * Outward links and beta credits shown on the member home page.
 *
 * Add the real addresses below and they appear automatically — entries with an
 * empty `url` are skipped, so nothing unverified is ever published. Keep these
 * to official YOUNGO accounts only.
 */
export const SOCIAL_LINKS = [
  { key: 'website', label: 'youngo.uno', url: '' },
  {
    key: 'instagram',
    label: 'Instagram',
    url: 'https://www.instagram.com/youngo.unfccc',
  },
  {
    key: 'facebook',
    label: 'Facebook',
    url: 'https://www.facebook.com/youngo.unfccc',
  },
  {
    key: 'linkedin',
    label: 'LinkedIn',
    url: 'https://www.linkedin.com/company/youngo-unfccc',
  },
  {
    key: 'youtube',
    label: 'YouTube',
    url: 'https://www.youtube.com/@youngo.unfccc',
  },
  { key: 'whatsapp', label: 'WhatsApp channel', url: '' },
]

export const publishedLinks = () => SOCIAL_LINKS.filter((link) => link.url)

export const COY_CURRENT = {
  title: 'COY21: Climate on Every Coast',
  url: 'https://climatecoy.com/history/coy21',
  note: 'The 21st Global Conference of Children and Youth, held 5–7 Nov 2026 in Antalya, ahead of COP31, with a Turkish and Australian youth co-host coalition. COP31 closed 22 Nov 2026. Next UNFCCC session: SB66 in Bonn, 7–17 June 2027.',
}

/**
 * Public climate resources and the official Conference of Youth site.
 */
export const YOUNGO_NETWORK = [
  {
    key: 'science',
    title: 'Climate Resource Hub',
    host: 'YOUNGO Hub',
    url: '/about/resources',
    body: 'Climate work, evidence, learning, and funding in a public, community-maintained catalogue.',
  },
  {
    key: 'coy',
    title: 'Conference of Youth',
    host: 'climatecoy.com',
    url: 'https://climatecoy.com/',
    body: 'COY21 met in Antalya before COP31. LCOY, RCOY, and the Global Youth Statement stay on the official site. The next UNFCCC session is SB66 in Bonn, June 2027.',
    current: COY_CURRENT,
  },
]

export const COY_SITE_LINKS = [
  { label: 'LCOY', href: 'https://climatecoy.com/lcoy' },
  { label: 'RCOY', href: 'https://climatecoy.com/rcoy' },
  { label: 'GYS', href: 'https://gys.youngohub.org/' },
  { label: 'COY21', href: 'https://climatecoy.com/history/coy21' },
]

/**
 * The two people who launched the Hub and keep it running. Names are shown as
 * written here; the Help page treats this as the complete maintainer list.
 */
export const HUB_LAUNCHERS = [
  {
    name: 'Example Person 52',
    focus: 'Product, engineering, policy & governance',
  },
  { name: 'Example Person 67', focus: 'Policy & governance' },
]
