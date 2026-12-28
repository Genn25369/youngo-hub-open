// YOUNGO Policies & Guidelines library (Phase 1).
// Source of truth: the public Drive folder "YOUNGO Policies and Guidelines"
// (https://drive.google.com/drive/folders/Example00000000000000000000000053)
// and its "YOUNGO Policies Translations" subfolder. The Hub links back to
// Drive; it does not mirror the documents. The Global Focal Point Mandate and
// the Election Process Guidelines adopted on 24 December 2026 are not in the
// folder yet, so those two link to the documents the Reforms Team announced.
//
// This module stays on the server: the library is for signed-in members only,
// so the catalogue (summaries, translation links) is served by
// GET /api/member/policies and is not bundled into the public JavaScript.
import { WORKING_GROUP_SLUGS } from '../../shared/workingGroups.js'
import {
  INCIDENT_REPORT,
  POLICY_DETAILS,
  REFORMS_TRACKER_HREF,
  REGISTRATION_POLICY_IDS,
} from './policyDetails.js'

export const POLICIES_FOLDER_HREF =
  'https://drive.google.com/drive/folders/Example00000000000000000000000053'
export const TRANSLATIONS_FOLDER_HREF =
  'https://drive.google.com/drive/folders/Example00000000000000000000000054'

const googleDoc = (id, tab) =>
  'https://docs.google.com/document/d/' +
  id +
  '/view' +
  (tab ? '?tab=' + tab : '')
const driveFile = (id) => 'https://drive.google.com/file/d/' + id + '/view'

export const POLICY_LANGUAGES = [
  { code: 'EN', label: 'English' },
  { code: 'AR', label: 'Arabic' },
  { code: 'ZH', label: 'Chinese (simplified)' },
  { code: 'FR', label: 'French' },
  { code: 'PT', label: 'Portuguese' },
  { code: 'RU', label: 'Russian' },
  { code: 'ES', label: 'Spanish' },
]

export const POLICY_TYPES = [
  { id: 'policy', label: 'Policy' },
  { id: 'guidelines', label: 'Guidelines' },
  { id: 'mandate', label: 'Mandate' },
  { id: 'principles', label: 'Principles' },
  { id: 'process', label: 'Process' },
  { id: 'agreement', label: 'Agreement' },
  { id: 'summary', label: 'Summary diagram' },
]

export const POLICY_CATEGORIES = [
  { id: 'conduct', label: 'Conduct & safeguarding' },
  { id: 'membership', label: 'Membership & selection' },
  { id: 'governance', label: 'Governance & decisions' },
  { id: 'mandates', label: 'Roles & mandates' },
  { id: 'conferences', label: 'Conferences of Youth' },
  { id: 'operations', label: 'Operations & tools' },
]

// Translation Drive IDs, checked on 23 Dec 2026. Twelve sets are in the
// Translations subfolder. The other five (safeguarding, child safeguarding, data
// protection, communication tools, liaisons) are linked only from the header of
// the English document, so listing the subfolder does not find them.
const POLICIES = [
  {
    id: 'principles',
    driveId: '1Example000000000000000000000000000000000055',
    title: 'YOUNGO Principles',
    category: 'conduct',
    type: 'principles',
    format: 'doc',
    year: 2021,
    status: 'Updated 2021',
    summary:
      'The shared principles every YOUNGO member commits to, in all interactions inside and outside the constituency.',
  },
  {
    id: 'code-of-conduct',
    driveId: '1Example000000000000000000000000000000000056',
    title: 'YOUNGO Code of Conduct',
    category: 'conduct',
    type: 'policy',
    format: 'doc',
    year: 2025,
    status: 'Updated 2025',
    issue: 'Issue 2',
    summary:
      'Rules of conduct for members: harassment, misuse of information, abuse of functions and financial misconduct, plus how conflicts are resolved.',
    translations: {
      AR: '1Example000000000000000000000000000000000057',
      ZH: '1Example000000000000000000000000000000000058',
      FR: '1Example000000000000000000000000000000000059',
      PT: '1Example000000000000000000000000000000000060',
      RU: '1Example000000000000000000000000000000000061',
      ES: '1Example000000000000000000000000000000000062',
    },
  },
  {
    id: 'safeguarding',
    driveId: '1Example000000000000000000000000000000000063',
    title: 'YOUNGO Safeguarding Policy',
    category: 'conduct',
    type: 'policy',
    format: 'doc',
    year: 2025,
    status: 'Adopted 2025',
    issue: 'Issue 1',
    summary:
      'How YOUNGO keeps its community safe and inclusive: respectful engagement, gender equity, personal boundaries and reporting abuse.',
    translations: {
      AR: '1Example000000000000000000000000000000000064',
      ZH: '1Example000000000000000000000000000000000065',
      FR: '1Example000000000000000000000000000000000066',
      PT: '1Example000000000000000000000000000000000067',
      RU: '1Example000000000000000000000000000000000068',
      ES: '1Example000000000000000000000000000000000069',
    },
  },
  {
    id: 'child-safeguarding',
    driveId: '1Example000000000000000000000000000000000070',
    title: 'YOUNGO Child Safeguarding Policy',
    category: 'conduct',
    type: 'policy',
    format: 'doc',
    year: 2024,
    status: 'Adopted 2024',
    summary:
      'Safeguards for engaging children (under 18) in YOUNGO activities, and the roles of Safeguarding Officers and the Safeguarding Team.',
    translations: {
      AR: '1Example000000000000000000000000000000000071',
      ZH: '1Example000000000000000000000000000000000072',
      FR: '1Example000000000000000000000000000000000073',
      PT: '1Example000000000000000000000000000000000074',
      RU: '1Example000000000000000000000000000000000075',
      ES: '1Example000000000000000000000000000000000076',
    },
  },
  {
    id: 'conflict-of-interest',
    driveId: 'Example0000000000000000000000000000000000026',
    title: 'YOUNGO Conflict of Interest Policy',
    category: 'conduct',
    type: 'policy',
    format: 'doc',
    year: 2024,
    status: 'Updated 2024',
    issue: 'Issue 2',
    summary:
      'Defines political, polluting and financial conflicts of interest, how to disclose them, and what happens when a conflict is not disclosed.',
    translations: {
      AR: '1Example000000000000000000000000000000000077',
      ZH: '1Example000000000000000000000000000000000078',
      FR: '1Example000000000000000000000000000000000079',
      PT: '1Example000000000000000000000000000000000080',
      RU: '1Example000000000000000000000000000000000081',
      ES: '1Example000000000000000000000000000000000082',
    },
  },
  {
    id: 'data-protection',
    driveId: '1Example000000000000000000000000000000000083',
    title: 'YOUNGO Data Protection Policy',
    category: 'conduct',
    type: 'policy',
    format: 'doc',
    year: 2024,
    status: 'Updated 2024',
    summary:
      'How YOUNGO collects, uses and protects the personal data of members, applicants, volunteers and event participants.',
    translations: {
      AR: '1Example000000000000000000000000000000000084',
      ZH: '1Example000000000000000000000000000000000085',
      FR: '1Example000000000000000000000000000000000086',
      PT: '1Example000000000000000000000000000000000087',
      RU: '1Example000000000000000000000000000000000088',
      ES: '1Example000000000000000000000000000000000089',
    },
  },
  {
    id: 'awareness-team',
    driveId: '1Example000000000000000000000000000000000090',
    title: 'YOUNGO Awareness Team Guidelines',
    category: 'conduct',
    type: 'guidelines',
    format: 'doc',
    year: 2020,
    status: 'Adopted 2020',
    summary:
      'The scope of the YOUNGO Awareness Team, which helps keep constituency spaces free from discrimination, harassment and abuse, and who can join it.',
  },
  {
    id: 'healthy-working-atmosphere',
    driveId: '1Example000000000000000000000000000000000091',
    title: 'GCT Agreement for a Healthy Working Atmosphere',
    category: 'conduct',
    type: 'agreement',
    format: 'doc',
    year: 2021,
    status: 'Adopted 2021',
    summary:
      'The Global Coordination Team working agreement on respectful behaviour, communication and a safe working environment.',
  },
  {
    id: 'membership',
    driveId: '1Example000000000000000000000000000000000092',
    title: 'YOUNGO Membership Policy',
    category: 'membership',
    type: 'policy',
    format: 'doc',
    year: 2025,
    status: 'Updated 2025',
    issue: 'Issue 2',
    summary:
      'Who can join YOUNGO, the difference between the Network and Constituency Work, member rights, renewal, and how membership ends.',
    translations: {
      AR: '1Example000000000000000000000000000000000093',
      ZH: '1Example000000000000000000000000000000000094',
      FR: '1Example000000000000000000000000000000000095',
      PT: '1Example000000000000000000000000000000000096',
      RU: '1Example000000000000000000000000000000000097',
      ES: '1Example000000000000000000000000000000000098',
    },
  },
  {
    id: 'selection-guidelines',
    driveId: '1Example000000000000000000000000000000000099',
    title: 'YOUNGO Selection Guidelines',
    category: 'membership',
    type: 'guidelines',
    format: 'doc',
    year: 2025,
    status: 'Updated 2025',
    issue: 'Issue 2',
    summary:
      'How internal YOUNGO selections are run, such as delegates to special sessions and representatives speaking on behalf of YOUNGO.',
    translations: {
      AR: '1Example000000000000000000000000000000000100',
      ZH: '1Example000000000000000000000000000000000101',
      FR: '1Example000000000000000000000000000000000102',
      PT: '1Example000000000000000000000000000000000103',
      RU: '1Example000000000000000000000000000000000104',
      ES: '1Example000000000000000000000000000000000105',
    },
  },
  {
    id: 'election-process-guidelines',
    driveId: 'Example0000000000000000000000000000000000048',
    tab: 't.3ub0hrjt4jr2',
    title: 'YOUNGO Election Process Guidelines',
    category: 'membership',
    type: 'guidelines',
    format: 'doc',
    year: 2026,
    status: 'Adopted 2026',
    issue: 'Issue 2',
    summary:
      'Rules for electing the Global Focal Points: who can stand and vote, the timeline, ranked voting, campaigning, complaints and appeals.',
  },
  {
    id: 'governance',
    driveId: '1Example000000000000000000000000000000000106',
    title: 'YOUNGO Governance Policy',
    category: 'governance',
    type: 'policy',
    format: 'doc',
    year: 2025,
    status: 'Updated 2025',
    issue: 'Issue 2',
    summary:
      'YOUNGO structure and ways of working: the Council, Global Coordination Team, Global Focal Points, Working Groups, Operational Teams and the Conference Coordination Team.',
    translations: {
      AR: '1Example000000000000000000000000000000000107',
      ZH: '1Example000000000000000000000000000000000108',
      FR: '1Example000000000000000000000000000000000109',
      PT: '1Example000000000000000000000000000000000110',
      RU: '1Example000000000000000000000000000000000111',
      ES: '1Example000000000000000000000000000000000112',
    },
  },
  {
    id: 'decision-making',
    driveId: '1Example000000000000000000000000000000000113',
    title: 'YOUNGO Decision-Making Processes',
    category: 'governance',
    type: 'process',
    format: 'doc',
    year: 2025,
    status: 'Updated 2025',
    issue: 'Issue 3',
    summary:
      'How YOUNGO takes decisions: standard and snap decisions, on-ground decisions, red and grey flags, and press and communications decisions.',
    translations: {
      AR: '1Example000000000000000000000000000000000114',
      ZH: '1Example000000000000000000000000000000000115',
      FR: '1Example000000000000000000000000000000000116',
      PT: '1Example000000000000000000000000000000000117',
      RU: '1Example000000000000000000000000000000000118',
      ES: '1Example000000000000000000000000000000000119',
    },
  },
  {
    id: 'decision-making-summary',
    driveId: '1Example0000000000000000000000120',
    title: 'Decision-Making Processes Summary (diagram)',
    category: 'governance',
    type: 'summary',
    format: 'image',
    year: 2025,
    status: 'Updated 2025',
    summary:
      'A one-page diagram summarising the YOUNGO Decision-Making Processes.',
  },
  {
    id: 'reforms-sop',
    driveId: '1Example000000000000000000000000000000000121',
    title: 'YOUNGO Reforms Standard Operating Process',
    category: 'governance',
    type: 'process',
    format: 'doc',
    year: 2025,
    status: 'Adopted 2025',
    issue: 'Issue 1',
    summary:
      'The steps for proposing and adopting reforms to YOUNGO procedures, mandates and guidelines in an open and inclusive way.',
    translations: {
      AR: '1Example000000000000000000000000000000000122',
      ZH: '1Example000000000000000000000000000000000123',
      FR: '1Example000000000000000000000000000000000124',
      PT: '1Example000000000000000000000000000000000125',
      RU: '1Example000000000000000000000000000000000126',
      ES: '1Example000000000000000000000000000000000127',
    },
  },
  {
    id: 'focal-point-mandate',
    driveId: 'Example0000000000000000000000000000000000047',
    tab: 't.nms8evdrxxnb',
    title: 'YOUNGO Global Focal Point Mandate',
    category: 'mandates',
    type: 'mandate',
    format: 'doc',
    year: 2026,
    status: 'Adopted 2026',
    issue: 'Issue 2',
    summary:
      'The role of the two Global Focal Points: their 18-month term, responsibilities, limits, allowance and accountability.',
  },
  {
    id: 'wg-contact-point-mandate',
    driveId: '1Example000000000000000000000000000000000128',
    title: 'YOUNGO Working Group Contact Point Mandate',
    category: 'mandates',
    type: 'mandate',
    format: 'doc',
    year: 2025,
    status: 'Updated 2025',
    issue: 'Issue 2',
    summary:
      'The role, requirements, responsibilities, selection, accountability and handover of Working Group Contact Points.',
    translations: {
      AR: '1Example000000000000000000000000000000000129',
      ZH: '1Example000000000000000000000000000000000130',
      FR: '1Example000000000000000000000000000000000131',
      PT: '1Example000000000000000000000000000000000132',
      RU: '1Example000000000000000000000000000000000133',
      ES: '1Example000000000000000000000000000000000134',
    },
  },
  {
    id: 'interim-gct-mandate',
    driveId: '1Example000000000000000000000000000000000135',
    title: 'YOUNGO Interim Global Coordination Team Mandate',
    category: 'mandates',
    type: 'mandate',
    format: 'doc',
    year: 2025,
    status: 'Adopted 2025',
    issue: 'Issue 1',
    summary:
      'The mandate of the interim Global Coordination Team: its administrative role, composition, decision-making authority and accountability.',
    translations: {
      AR: '1Example000000000000000000000000000000000136',
      ZH: '1Example000000000000000000000000000000000137',
      FR: '1Example000000000000000000000000000000000138',
      PT: '1Example000000000000000000000000000000000139',
      RU: '1Example000000000000000000000000000000000140',
      ES: '1Example000000000000000000000000000000000141',
    },
  },
  {
    id: 'cop30-cct-mandate',
    driveId: '1Example000000000000000000000000000000000142',
    title: 'YOUNGO COP30 Conference Coordination Team Mandate',
    category: 'mandates',
    type: 'mandate',
    format: 'doc',
    year: 2025,
    status: 'Adopted 2025',
    issue: 'Issue 1',
    summary:
      'The mandate of the interim COP30 Conference Coordination Team, which prepared and coordinated YOUNGO presence at COP30.',
    translations: {
      AR: '1Example000000000000000000000000000000000143',
      ZH: '1Example000000000000000000000000000000000144',
      FR: '1Example000000000000000000000000000000000145',
      PT: '1Example000000000000000000000000000000000146',
      RU: '1Example000000000000000000000000000000000147',
      ES: '1Example000000000000000000000000000000000148',
    },
  },
  {
    id: 'lcoy-policy',
    driveId: '1Example000000000000000000000000000000000149',
    title: 'YOUNGO Local Conferences of Youth (LCOY) Policy',
    category: 'conferences',
    type: 'policy',
    format: 'doc',
    year: 2026,
    status: 'Adopted 2026',
    issue: 'Issue 4',
    summary:
      'Expectations for Local Conferences of Youth, and how organisers request and receive YOUNGO recognition and support.',
    translations: {
      AR: '1Example000000000000000000000000000000000150',
      ZH: '1Example000000000000000000000000000000000151',
      FR: '1Example000000000000000000000000000000000152',
      PT: '1Example000000000000000000000000000000000153',
      RU: '1Example000000000000000000000000000000000154',
      ES: '1Example000000000000000000000000000000000155',
    },
  },
  {
    id: 'rcoy-policy',
    driveId: '1Example000000000000000000000000000000000156',
    title: 'YOUNGO Regional Conference of Youth (RCOY) Policy',
    category: 'conferences',
    type: 'policy',
    format: 'doc',
    year: 2026,
    status: '2026 edition',
    issue: 'Issue 4',
    summary:
      'Expectations for Regional Conferences of Youth, the approval process for organisers, and when YOUNGO officially supports and recognises an RCOY.',
  },
  {
    id: 'liaison-guidelines',
    driveId: '1Example000000000000000000000000000000000157',
    title: 'YOUNGO L/R/GCOY Liaison Guidelines',
    category: 'conferences',
    type: 'guidelines',
    format: 'doc',
    year: 2024,
    status: 'Adopted 2024',
    summary:
      'The role of the L/R/GCOY Liaisons who keep communication between YOUNGO and local, regional and global COY organisers.',
    translations: {
      AR: '1Example000000000000000000000000000000000158',
      ZH: '1Example000000000000000000000000000000000159',
      FR: '1Example000000000000000000000000000000000160',
      PT: '1Example000000000000000000000000000000000161',
      RU: '1Example000000000000000000000000000000000162',
      ES: '1Example000000000000000000000000000000000163',
    },
  },
  {
    id: 'youth-pavilion',
    driveId: '1Example0000000000000000000000164',
    title: 'YOUNGO Youth Pavilion Guiding Principles',
    category: 'conferences',
    type: 'principles',
    format: 'pdf',
    year: 2022,
    status: 'Adopted 2022',
    summary:
      'Principles for Youth Pavilions run with partners at COPs and SBs, including youth-led programming and fair division of event slots.',
  },
  {
    id: 'communication-tools',
    driveId: '1Example000000000000000000000000000000000165',
    title: 'YOUNGO Communication and Work Tools Policy',
    category: 'operations',
    type: 'policy',
    format: 'doc',
    year: 2024,
    status: 'Adopted 2024',
    summary:
      'Guidelines for using the YOUNGO Google Workspace: joining and leaving, accounts, organisation and security.',
    translations: {
      AR: '1Example000000000000000000000000000000000166',
      ZH: '1Example000000000000000000000000000000000167',
      FR: '1Example000000000000000000000000000000000168',
      PT: '1Example000000000000000000000000000000000169',
      RU: '1Example000000000000000000000000000000000170',
      ES: '1Example000000000000000000000000000000000171',
    },
  },
  {
    id: 'funding-guidelines',
    driveId: '1Example000000000000000000000000000000000172',
    title: 'YOUNGO Funding Guidelines',
    category: 'operations',
    type: 'guidelines',
    format: 'doc',
    year: 2025,
    status: 'Adopted 2025',
    issue: 'Issue 1',
    summary:
      'Eligibility for funded opportunities, expenses, fundraising, distributing funds through the Social Change Nest, and transparency and reporting.',
    translations: {
      AR: '1Example000000000000000000000000000000000173',
      ZH: '1Example000000000000000000000000000000000174',
      FR: '1Example000000000000000000000000000000000175',
      PT: '1Example000000000000000000000000000000000176',
      RU: '1Example000000000000000000000000000000000177',
      ES: '1Example000000000000000000000000000000000178',
    },
  },
  {
    id: 'pool-badges',
    driveId: '1Example000000000000000000000000000000000179',
    title: 'YOUNGO Pool Badges Allocation Policy',
    category: 'operations',
    type: 'policy',
    format: 'doc',
    year: 2018,
    status: 'Adopted 2018',
    summary:
      'How YOUNGO allocates its pool of UNFCCC accreditation badges, to widen access for young people who cannot get accreditation otherwise.',
  },
  {
    id: 'recognition-certificates',
    driveId: '1Example0000000000000000000000180',
    title: 'YOUNGO Recognition Certificates and Letters Guidelines',
    category: 'operations',
    type: 'guidelines',
    format: 'word',
    year: 2019,
    status: 'Adopted 2019',
    summary:
      'Who can receive a YOUNGO recognition certificate or letter for voluntary work, how to apply, and how signing works.',
  },
]

const FORMAT_LABELS = {
  doc: 'Google Doc',
  pdf: 'PDF',
  image: 'Image',
  word: 'Word file',
}

function hrefFor({ format, driveId, tab }) {
  return format === 'doc' || format === 'word'
    ? googleDoc(driveId, tab)
    : driveFile(driveId)
}

function present(policy) {
  const languages = [
    {
      code: 'EN',
      label: 'English',
      href: hrefFor(policy),
    },
    ...POLICY_LANGUAGES.filter(
      (lang) => lang.code !== 'EN' && policy.translations?.[lang.code],
    ).map((lang) => ({
      code: lang.code,
      label: lang.label,
      href: googleDoc(policy.translations[lang.code]),
    })),
  ]
  const category = POLICY_CATEGORIES.find((c) => c.id === policy.category)
  const type = POLICY_TYPES.find((t) => t.id === policy.type)
  return {
    id: policy.id,
    title: policy.title,
    summary: policy.summary,
    category: policy.category,
    categoryLabel: category?.label || policy.category,
    type: policy.type,
    typeLabel: type?.label || policy.type,
    format: policy.format,
    formatLabel: FORMAT_LABELS[policy.format] || policy.format,
    year: policy.year ?? null,
    status: policy.status || null,
    issue: policy.issue || null,
    underReform: Boolean(policy.underReform),
    href: hrefFor(policy),
    languages,
    ...POLICY_DETAILS[policy.id],
  }
}

export const POLICY_LIBRARY = POLICIES.map(present)

const COMMON_GROUP_POLICIES = [
  'wg-contact-point-mandate',
  'code-of-conduct',
  'safeguarding',
]
const GROUP_POLICIES = {
  coy: ['lcoy-policy', 'rcoy-policy', 'liaison-guidelines', 'youth-pavilion'],
  'conflict-of-interest': ['conflict-of-interest'],
}

export function policiesForGroup(slug) {
  if (!WORKING_GROUP_SLUGS.has(slug)) return []
  const ids = [...(GROUP_POLICIES[slug] || []), ...COMMON_GROUP_POLICIES]
  return ids
    .map((id) => POLICY_LIBRARY.find((p) => p.id === id))
    .filter(Boolean)
}

export function policyLibraryPayload({ group } = {}) {
  if (group !== undefined) {
    return { group, items: policiesForGroup(group) }
  }
  const years = [...new Set(POLICY_LIBRARY.map((p) => p.year).filter(Boolean))]
    .sort((a, b) => b - a)
    .map((year) => ({ id: String(year), label: String(year) }))
  return {
    folder: {
      title: 'YOUNGO Policies and Guidelines',
      href: POLICIES_FOLDER_HREF,
    },
    translationsFolder: {
      title: 'YOUNGO Policies Translations',
      href: TRANSLATIONS_FOLDER_HREF,
    },
    categories: POLICY_CATEGORIES,
    types: POLICY_TYPES,
    years,
    languages: POLICY_LANGUAGES,
    registrationIds: REGISTRATION_POLICY_IDS,
    incidentReport: INCIDENT_REPORT,
    reformsTrackerHref: REFORMS_TRACKER_HREF,
    items: POLICY_LIBRARY,
  }
}
