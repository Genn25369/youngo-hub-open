// What each policy page adds to the library entry of the same id.
//
// Written from the English documents and checked on 23 December 2026. Dates
// come from each document's own control sheet, so they can be more exact than
// the year in the Drive file name. When a policy is reformed, update it here
// and in policyLibrary.js. Server only, like the library itself.

// Accepted on both registration forms.
export const REGISTRATION_POLICY_IDS = [
  'principles',
  'code-of-conduct',
  'conflict-of-interest',
  'data-protection',
]

// Both are published in the Safeguarding Policy.
export const INCIDENT_REPORT = {
  formHref: 'https://forms.gle/Example0000000023',
  email: 'contact-83@example.org',
}

// Linked from the Reforms Standard Operating Process.
export const REFORMS_TRACKER_HREF =
  'https://docs.google.com/spreadsheets/d/Example0000000000000000000000000000000000052/view'

/**
 * @typedef {object} PolicyDetails
 * @property {string} [adopted] ISO date, as precise as the document gives it
 * @property {string} [adoptedBy]
 * @property {string} [updated]
 * @property {string} [replaces]
 * @property {string} [nextReview] year and month
 * @property {string} [draft] the version, when the text says it is not adopted
 * @property {'past'} [flag] written for a conference that is over
 * @property {string} [keywords] other words people search for
 * @property {string[]} covers
 * @property {{title: string, items: string[][]}} [steps]
 * @property {boolean} [report] show how to report an incident
 * @property {boolean} [privacy] link to the Hub's own privacy notice
 * @property {string} [documentNote] what to know before opening the document
 * @property {string} [translationNote]
 * @property {string[]} related
 */

/** @type {Record<string, PolicyDetails>} */
export const POLICY_DETAILS = {
  principles: {
    updated: '2021-08-02',
    covers: [
      'Seven shared principles: climate action, openness, inclusiveness, dignity, horizontality, transparency and integrity',
      'They apply from the moment someone joins, inside and outside the constituency',
      'No principle ranks above another',
      'They guide fair decisions where no specific rule exists',
    ],
    related: ['code-of-conduct', 'safeguarding'],
  },
  'code-of-conduct': {
    adopted: '2025-02-03',
    adoptedBy: 'the YOUNGO Constituency',
    replaces: 'Issue 1, 18 August 2024',
    nextReview: '2027-01',
    keywords: 'bullying abuse discrimination incident report',
    covers: [
      'Physical, mental and sexual harassment',
      'Undue use of confidential or public information',
      'Function abuse and financial misconduct',
      'Mediation and arbitration between members',
      'A separate process for incidents on the ground',
    ],
    steps: {
      title: 'What happens after a complaint',
      items: [
        ['Complaint', 'Section 4.2.1'],
        ['Evaluation', 'Section 4.2.2'],
        ['Investigation', 'Section 4.2.3'],
        ['Judgement', 'Section 4.2.4'],
        ['Enforcement', 'Section 4.2.5'],
      ],
    },
    report: true,
    related: ['safeguarding', 'child-safeguarding', 'conflict-of-interest'],
  },
  safeguarding: {
    adopted: '2025-01-15',
    adoptedBy: 'the YOUNGO Council',
    nextReview: '2027-02',
    keywords: 'harassment bullying discrimination incident',
    covers: [
      'Inclusive and respectful language',
      'Gender inclusivity, equality and equity',
      'Personal boundaries in meetings, photos and videos',
      'Conduct in online meetings, chats and WhatsApp groups',
      'How to report abuse to the Awareness Team',
    ],
    report: true,
    related: ['child-safeguarding', 'code-of-conduct', 'awareness-team'],
  },
  'child-safeguarding': {
    adopted: '2024-10-29',
    keywords: 'children minors abuse harassment incident',
    covers: [
      'Membership for under-18s, with a guardian consent form',
      'What safeguarding officers do',
      'How concerns between children are handled with parents or guardians',
      'Consent and retention rules for children’s data',
    ],
    report: true,
    related: ['safeguarding', 'code-of-conduct', 'data-protection'],
  },
  'conflict-of-interest': {
    adopted: '2024-12-15',
    adoptedBy: 'the YOUNGO Council',
    replaces: 'Issue 1, 18 August 2024',
    nextReview: '2027-01',
    covers: [
      'Actual, perceived and potential conflicts',
      'Three strands: polluting, political or party, and financial',
      'How to tell whether a conflict exists',
      'How to disclose one, and what happens if someone does not',
      'How a conflict is resolved',
    ],
    related: ['code-of-conduct', 'selection-guidelines'],
  },
  'data-protection': {
    adopted: '2024-08-18',
    updated: '2024-10-02',
    keywords: 'privacy gdpr personal information',
    covers: [
      'Personal data is handled in line with the EU GDPR',
      'You can ask for access to your data, or for changes or deletion',
      'Requests go to the Data Controllers',
      'Retention, security and what happens after a breach',
    ],
    privacy: true,
    translationNote:
      'The translated files are titled as the 2024 reform proposal. Check the English text for the adopted wording.',
    related: ['communication-tools', 'child-safeguarding'],
  },
  'awareness-team': {
    adopted: '2020',
    keywords: 'abuse bullying incident report',
    covers: [
      'Support for anyone who experiences discrimination or harassment',
      'Requirements for joining, including at least six months in YOUNGO',
      'Yearly rotation and confidentiality',
      'How the team investigates and reports incidents',
    ],
    report: true,
    related: ['code-of-conduct', 'safeguarding'],
  },
  'healthy-working-atmosphere': {
    adopted: '2021',
    covers: [
      'Written by the Global Coordination Team, for its own members',
      'Agreements on participation and on respect',
      'Members are expected to call out violations',
    ],
    related: ['interim-gct-mandate', 'code-of-conduct'],
  },
  membership: {
    adopted: '2025-02-03',
    adoptedBy: 'the YOUNGO Constituency',
    updated: '2025-05-04',
    replaces: 'Issue 1, 18 August 2024',
    keywords: 'join register leave',
    covers: [
      'Who can register, as a person or an organisation',
      'The two types: YOUNGO Network and Constituency Work',
      'The rights each type gives',
      'Renewal and the end of membership',
    ],
    related: ['governance', 'code-of-conduct'],
  },
  'selection-guidelines': {
    adopted: '2025-06-01',
    adoptedBy: 'the YOUNGO Council',
    replaces: 'Issue 1, 2017',
    nextReview: '2027-01',
    covers: [
      'The standard process, before, during and after selection',
      'How a selection committee is formed, with at least three members',
      'Gender and regional balance',
      'Nominations made by thematic working groups',
      'Preventing conflicts of interest during a selection',
    ],
    related: [
      'conflict-of-interest',
      'funding-guidelines',
      'wg-contact-point-mandate',
    ],
  },
  'election-process-guidelines': {
    adopted: '2026-12-24',
    replaces: 'Issue 1, 13 November 2019',
    documentNote:
      'The document is still marked “Draft” at the top. It is the text adopted on 24 December 2026.',
    keywords: 'epg vote voting focal points gfp eft reform',
    covers: [
      'The Election Facilitation Team and its duties',
      'The yearly timeline, from nominations in October to voting in December',
      'Who can stand: from age 18, finishing the term before 35, with the backing of an admitted NGO',
      'Who can vote: one vote for each registered member and each listed organisation',
      'Ranked voting, with a quorum of 400 individuals and 20 organisations',
      'Campaigning, complaints and appeals',
    ],
    related: ['focal-point-mandate', 'governance'],
  },
  governance: {
    adopted: '2025-02-03',
    adoptedBy: 'the YOUNGO Council',
    updated: '2025-09-19',
    covers: [
      'The YOUNGO Council',
      'The Global Coordination Team',
      'The Global Focal Points',
      'Working groups and operational teams',
      'The Conference Coordination Team',
    ],
    related: [
      'decision-making',
      'interim-gct-mandate',
      'wg-contact-point-mandate',
    ],
  },
  'decision-making': {
    adopted: '2024-08-19',
    adoptedBy: 'YOUNGO members',
    updated: '2025-09-19',
    replaces: 'Issue 2, 15 April 2025',
    keywords: 'vote voting council consensus',
    covers: [
      'Standard and snap decisions, online and on the ground',
      'Red flags and grey flags for raising a concern',
      'Press and social media decisions',
      'Templates for proposals and flags',
    ],
    steps: {
      title: 'The basic process',
      items: [
        ['Presentation', 'The proposal goes to the body that decides'],
        ['Consultation', 'Members comment and raise flags'],
        ['Revision', 'Comments and flags are addressed'],
        ['Decision', 'The revised text is sent for adoption'],
        ['Vote', 'Only without consensus, over 24 hours'],
      ],
    },
    related: ['decision-making-summary', 'governance', 'reforms-sop'],
  },
  'decision-making-summary': {
    updated: '2025',
    covers: ['An image that summarises the Decision-Making Processes'],
    related: ['decision-making'],
  },
  'reforms-sop': {
    adopted: '2025-05-09',
    adoptedBy: 'the YOUNGO Council',
    keywords: 'amend update change',
    covers: [
      'Any member can start a reform',
      'The Reforms Team supports the process but does not decide',
      'A tracker lists current policies and open reforms',
      'Templates for the first email and the control sheet',
    ],
    steps: {
      title: 'How a reform works',
      items: [
        ['Propose', 'Email the constituency and invite others to join'],
        ['Draft', 'A task force prepares a working text'],
        ['Consult', 'The task force reports back at least monthly'],
        ['Adopt', 'The final text goes to the body that decides'],
      ],
    },
    related: ['decision-making', 'governance'],
  },
  'focal-point-mandate': {
    adopted: '2026-12-24',
    replaces: 'The 2014 mandate',
    documentNote:
      'The document is still marked “Draft” at the top. It is the text adopted on 24 December 2026.',
    keywords: 'election gfp fp cfp reform',
    covers: [
      'One Focal Point from the Global North and one from the Global South, elected every year',
      'An 18-month term: 6 months alongside the outgoing Focal Points, then 12 months with the official mandate',
      'Work with the UNFCCC Secretariat, COP Presidencies and other constituencies',
      'What Focal Points are not responsible for, and what they may not do',
      'The monthly allowance, which depends on YOUNGO’s finances',
      'Oversight, absence, resignation and removal',
    ],
    related: ['election-process-guidelines', 'governance'],
  },
  'wg-contact-point-mandate': {
    adopted: '2025-07-24',
    adoptedBy: 'the YOUNGO Council',
    replaces: 'Issue 1, 2022',
    keywords: 'wg cp',
    covers: [
      'Two Contact Points for each working group',
      'A one-year term, with a possible second for the same group',
      'At least six months active in the group before applying',
      'Accountability, vacancies and handover',
    ],
    related: ['selection-guidelines', 'governance'],
  },
  'interim-gct-mandate': {
    adopted: '2025-09-09',
    adoptedBy: 'the YOUNGO Council',
    keywords: 'gct',
    covers: [
      'Fifteen coordinators in five areas of work',
      'Authority over administrative matters',
      'Selection, reporting, vacancies and handover',
    ],
    related: ['governance', 'healthy-working-atmosphere'],
  },
  'cop30-cct-mandate': {
    adopted: '2025-09-19',
    adoptedBy: 'the YOUNGO Council',
    flag: 'past',
    covers: [
      'Valid for COP30 only',
      'Four coordinators, two for logistics and two for strategy and advocacy',
      'Responsibilities, limits and accountability',
    ],
    related: ['governance'],
  },
  'lcoy-policy': {
    adopted: '2026-01-29',
    adoptedBy: 'the YOUNGO Council',
    replaces: 'Issue 3, 2019',
    covers: [
      'One LCOY for each country',
      'Who can host, including residence and age requirements',
      'Two application rounds a year',
      'Safeguards for participants under 18',
      'Rights and responsibilities of hosts',
    ],
    related: ['liaison-guidelines', 'rcoy-policy', 'child-safeguarding'],
  },
  'rcoy-policy': {
    replaces: 'Issue 3, 2019',
    draft: 'Draft Version 0.1',
    covers: [
      'One RCOY for each global region',
      'Principles and minimum requirements',
      'How hosts apply and are approved',
      'Oversight, and withdrawal of endorsement',
    ],
    related: ['lcoy-policy', 'liaison-guidelines', 'reforms-sop'],
  },
  'liaison-guidelines': {
    adopted: '2024-12-07',
    keywords: 'lcoy rcoy gcoy',
    covers: [
      'Two liaisons each for LCOYs, RCOYs and the global COY',
      'Qualifications and a one-year term',
      'Conflicts of interest that rule a candidate out',
    ],
    related: ['lcoy-policy', 'rcoy-policy', 'selection-guidelines'],
  },
  'youth-pavilion': {
    adopted: '2022',
    covers: [
      'Youth-led programming and a fair share of event slots',
      'Digital participation and media access',
      'Transparent funding',
      'An accessible and sustainable design',
    ],
    related: ['governance'],
  },
  'communication-tools': {
    adopted: '2024-08-18',
    keywords: 'google drive email calendar',
    covers: [
      'Accounts for members who join or leave',
      'Administrator roles and two-step verification',
      'Shared email accounts for roles and teams',
      'Public meetings go in the YOUNGO calendar',
    ],
    translationNote:
      'The translated files are titled as the 2024 reform proposal. Check the English text for the adopted wording.',
    related: ['data-protection', 'code-of-conduct'],
  },
  'funding-guidelines': {
    adopted: '2025-05-26',
    adoptedBy: 'the YOUNGO Council',
    keywords: 'money travel grant finance',
    covers: [
      'At least six months of membership to be eligible',
      'Allowances for expenses',
      'A report within four weeks of the funded activity',
      'How funds are raised, approved and disclosed',
    ],
    related: ['selection-guidelines', 'conflict-of-interest'],
  },
  'pool-badges': {
    adopted: '2018',
    keywords: 'accreditation cop',
    covers: [
      'How many badges are available, and where they come from',
      'A YOUNGO-wide selection',
      'About half for people who have attended before, and half for newcomers',
    ],
    related: ['selection-guidelines'],
  },
  'recognition-certificates': {
    adopted: '2019',
    covers: [
      'Which contributions qualify',
      'How a request is processed and signed',
      'Application questions and sample letters',
    ],
    related: ['membership'],
  },
}
