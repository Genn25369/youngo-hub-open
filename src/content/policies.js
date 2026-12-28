/**
 * Official YOUNGO Policies & Guidelines catalog.
 * Source of truth: public Google Drive folder (not mirrored into the hub).
 * Hub points members back to Drive — it does not replace it.
 *
 * Folder: https://drive.google.com/drive/folders/Example00000000000000000000000053
 * IDs scraped from that folder listing (2026-07-18). Re-verify if docs move.
 * The Focal Point Mandate and Election Process Guidelines adopted on 24 December
 * 2026 are not in the folder yet: those two are the documents announced then.
 */

export const POLICIES_FOLDER = {
  id: 'Example00000000000000000000000053',
  title: 'YOUNGO Policies and Guidelines',
  href: 'https://drive.google.com/drive/folders/Example00000000000000000000000053',
  translationsFolder: {
    id: 'Example00000000000000000000000054',
    title: 'YOUNGO Policies Translations',
    href: 'https://drive.google.com/drive/folders/Example00000000000000000000000054',
  },
}

/** @typedef {'doc'|'pdf'|'image'|'folder'} PolicyKind */
/** @typedef {{ id: string, title: string, kind: PolicyKind, category: string, year?: number, href: string, note?: string }} PolicyDoc */

function driveFile(id) {
  return `https://drive.google.com/file/d/${id}/view`
}

function googleDoc(id, tab) {
  return `https://docs.google.com/document/d/${id}/view${tab ? `?tab=${tab}` : ''}`
}

/** Core English policies + mandates from the official folder (excludes translation copies). */
export const OFFICIAL_POLICIES = /** @type {PolicyDoc[]} */ ([
  // Conduct & safeguarding
  {
    id: '1Example000000000000000000000000000000000055',
    title: 'YOUNGO Principles',
    kind: 'doc',
    category: 'conduct',
    year: 2021,
    href: googleDoc('1Example000000000000000000000000000000000055'),
  },
  {
    id: '1Example000000000000000000000000000000000056',
    title: 'YOUNGO Code of Conduct',
    kind: 'doc',
    category: 'conduct',
    year: 2025,
    href: googleDoc('1Example000000000000000000000000000000000056'),
  },
  {
    id: '1Example000000000000000000000000000000000063',
    title: 'YOUNGO Safeguarding Policy',
    kind: 'doc',
    category: 'conduct',
    year: 2025,
    href: googleDoc('1Example000000000000000000000000000000000063'),
  },
  {
    id: '1Example000000000000000000000000000000000070',
    title: 'YOUNGO Child Safeguarding Policy',
    kind: 'doc',
    category: 'conduct',
    year: 2024,
    href: googleDoc('1Example000000000000000000000000000000000070'),
  },
  {
    id: 'Example0000000000000000000000000000000000026',
    title: 'YOUNGO Conflict of Interest Policy',
    kind: 'doc',
    category: 'conduct',
    year: 2024,
    href: googleDoc('Example0000000000000000000000000000000000026'),
  },
  {
    id: '1Example000000000000000000000000000000000083',
    title: 'YOUNGO Data Protection Policy',
    kind: 'doc',
    category: 'conduct',
    year: 2024,
    href: googleDoc('1Example000000000000000000000000000000000083'),
  },
  {
    id: '1Example000000000000000000000000000000000090',
    title: 'YOUNGO Awareness Team Guidelines',
    kind: 'doc',
    category: 'conduct',
    year: 2020,
    href: googleDoc('1Example000000000000000000000000000000000090'),
  },
  {
    id: '1Example000000000000000000000000000000000091',
    title: 'GCT Agreement for a Healthy Working Atmosphere',
    kind: 'doc',
    category: 'conduct',
    year: 2021,
    href: googleDoc('1Example000000000000000000000000000000000091'),
  },

  // Membership & selection
  {
    id: '1Example000000000000000000000000000000000092',
    title: 'YOUNGO Membership Policy',
    kind: 'doc',
    category: 'membership',
    year: 2025,
    href: googleDoc('1Example000000000000000000000000000000000092'),
    note: 'Also summarised in-hub under Onboarding.',
  },
  {
    id: '1Example000000000000000000000000000000000099',
    title: 'YOUNGO Selection Guidelines',
    kind: 'doc',
    category: 'membership',
    year: 2025,
    href: googleDoc('1Example000000000000000000000000000000000099'),
  },
  {
    id: 'Example0000000000000000000000000000000000048',
    title: 'YOUNGO Election Process Guidelines',
    kind: 'doc',
    category: 'membership',
    year: 2026,
    href: googleDoc(
      'Example0000000000000000000000000000000000048',
      't.3ub0hrjt4jr2',
    ),
  },

  // Governance & decision-making
  {
    id: '1Example000000000000000000000000000000000106',
    title: 'YOUNGO Governance Policy',
    kind: 'doc',
    category: 'governance',
    year: 2025,
    href: googleDoc('1Example000000000000000000000000000000000106'),
  },
  {
    id: '1Example000000000000000000000000000000000113',
    title: 'YOUNGO Decision-Making Processes',
    kind: 'doc',
    category: 'governance',
    year: 2025,
    href: googleDoc('1Example000000000000000000000000000000000113'),
  },
  {
    id: '1Example0000000000000000000000120',
    title: 'Decision-Making Processes Summary (diagram)',
    kind: 'image',
    category: 'governance',
    year: 2025,
    href: driveFile('1Example0000000000000000000000120'),
  },
  {
    id: '1Example000000000000000000000000000000000121',
    title: 'YOUNGO Reforms Standard Operating Process',
    kind: 'doc',
    category: 'governance',
    year: 2025,
    href: googleDoc('1Example000000000000000000000000000000000121'),
  },

  // Roles & mandates
  {
    id: 'Example0000000000000000000000000000000000047',
    title: 'YOUNGO Global Focal Point Mandate',
    kind: 'doc',
    category: 'mandates',
    year: 2026,
    href: googleDoc(
      'Example0000000000000000000000000000000000047',
      't.nms8evdrxxnb',
    ),
  },
  {
    id: '1Example000000000000000000000000000000000128',
    title: 'YOUNGO Working Group Contact Point Mandate',
    kind: 'doc',
    category: 'mandates',
    year: 2025,
    href: googleDoc('1Example000000000000000000000000000000000128'),
  },
  {
    id: '1Example000000000000000000000000000000000135',
    title: 'YOUNGO Interim Global Coordination Team Mandate',
    kind: 'doc',
    category: 'mandates',
    year: 2025,
    href: googleDoc('1Example000000000000000000000000000000000135'),
  },
  {
    id: '1Example000000000000000000000000000000000142',
    title: 'YOUNGO COP30 Conference Coordination Team Mandate',
    kind: 'doc',
    category: 'mandates',
    year: 2025,
    href: googleDoc('1Example000000000000000000000000000000000142'),
  },

  // Conferences of Youth
  {
    id: '1Example000000000000000000000000000000000149',
    title: 'YOUNGO Local Conferences Of Youth (LCOY) Policy',
    kind: 'doc',
    category: 'conferences',
    href: googleDoc('1Example000000000000000000000000000000000149'),
  },
  {
    id: '1Example000000000000000000000000000000000156',
    title: 'YOUNGO Regional Conference of Youth (RCOY) Policy',
    kind: 'doc',
    category: 'conferences',
    year: 2026,
    href: googleDoc('1Example000000000000000000000000000000000156'),
  },
  {
    id: '1Example000000000000000000000000000000000157',
    title: 'YOUNGO L/R/GCOY Liaison Guidelines',
    kind: 'doc',
    category: 'conferences',
    year: 2024,
    href: googleDoc('1Example000000000000000000000000000000000157'),
  },
  {
    id: '1Example0000000000000000000000164',
    title: 'YOUNGO Youth Pavilion Guiding Principles',
    kind: 'pdf',
    category: 'conferences',
    year: 2022,
    href: driveFile('1Example0000000000000000000000164'),
  },

  // Operations
  {
    id: '1Example000000000000000000000000000000000165',
    title: 'YOUNGO Communication and Work Tools Policy',
    kind: 'doc',
    category: 'operations',
    year: 2024,
    href: googleDoc('1Example000000000000000000000000000000000165'),
  },
  {
    id: '1Example000000000000000000000000000000000172',
    title: 'YOUNGO Funding Guidelines',
    kind: 'doc',
    category: 'operations',
    year: 2025,
    href: googleDoc('1Example000000000000000000000000000000000172'),
  },
  {
    id: '1Example000000000000000000000000000000000179',
    title: 'YOUNGO Pool Badges Allocation Policy',
    kind: 'doc',
    category: 'operations',
    year: 2018,
    href: googleDoc('1Example000000000000000000000000000000000179'),
  },
  {
    id: '1Example0000000000000000000000180',
    title: 'YOUNGO Recognition Certificates and Letters Guidelines',
    kind: 'doc',
    category: 'operations',
    year: 2019,
    href: driveFile('1Example0000000000000000000000180'),
    note: 'Word file in Drive.',
  },
])

export const POLICY_CATEGORIES = [
  { id: 'conduct', label: 'Conduct & safeguarding' },
  { id: 'membership', label: 'Membership & selection' },
  { id: 'governance', label: 'Governance & decisions' },
  { id: 'mandates', label: 'Roles & mandates' },
  { id: 'conferences', label: 'Conferences of Youth' },
  { id: 'operations', label: 'Operations & tools' },
]

/** Quick lookups used by gates / course copy. */
export const POLICY_BY_SLUG = {
  principles: OFFICIAL_POLICIES.find(
    (p) => p.id === '1Example000000000000000000000000000000000055',
  ),
  codeOfConduct: OFFICIAL_POLICIES.find(
    (p) => p.id === '1Example000000000000000000000000000000000056',
  ),
  safeguarding: OFFICIAL_POLICIES.find(
    (p) => p.id === '1Example000000000000000000000000000000000063',
  ),
  childSafeguarding: OFFICIAL_POLICIES.find(
    (p) => p.id === '1Example000000000000000000000000000000000070',
  ),
  conflictOfInterest: OFFICIAL_POLICIES.find(
    (p) => p.id === 'Example0000000000000000000000000000000000026',
  ),
  dataProtection: OFFICIAL_POLICIES.find(
    (p) => p.id === '1Example000000000000000000000000000000000083',
  ),
  membership: OFFICIAL_POLICIES.find(
    (p) => p.id === '1Example000000000000000000000000000000000092',
  ),
  governance: OFFICIAL_POLICIES.find(
    (p) => p.id === '1Example000000000000000000000000000000000106',
  ),
  decisionMaking: OFFICIAL_POLICIES.find(
    (p) => p.id === '1Example000000000000000000000000000000000113',
  ),
  focalPointMandate: OFFICIAL_POLICIES.find(
    (p) => p.id === 'Example0000000000000000000000000000000000047',
  ),
}

export function policiesInCategory(categoryId) {
  return OFFICIAL_POLICIES.filter((p) => p.category === categoryId)
}
