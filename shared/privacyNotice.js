/**
 * Privacy notice shown during YOUNGO Hub registration.
 *
 * It explains how this application handles data. It does not replace the
 * constituency's Data Protection Policy in the official policy folder.
 *
 * The client renders this file and the server records its version at consent.
 *
 * Increase PRIVACY_VERSION when collection, purpose, access, retention, or
 * processors change. Existing members will then be asked to consent again.
 *
 * PRIVACY_META contains the operational commitments made by this notice. Values
 * covered by the Membership Policy follow Issue 2; the remaining defaults await
 * Council confirmation through the Hub establishment DMP.
 */

export const PRIVACY_VERSION = 'v3-2026-10-10'

export const PRIVACY_META = {
  name: 'YOUNGO Hub Privacy Notice',
  version: PRIVACY_VERSION,
  effectiveFrom: '10 October 2026',
  status:
    'Proposed — pending Council approval via the YOUNGO Hub establishment DMP',
  controller: 'YOUNGO — the Children and Youth Constituency of the UNFCCC',
  operatedBy: 'YOUNGO Hub Team, accountable to YOUNGO Council',
  contactEmail: 'membership@youngoclimate.org',
  altContactEmail: 'youngomembership@gmail.com',
  /** Infrastructure providers that process data on YOUNGO's behalf. */
  processors: [
    {
      name: 'Railway',
      role: 'Application hosting and managed PostgreSQL database',
      href: 'https://railway.com/legal/privacy',
    },
  ],
  relatedPolicies: [
    {
      label: 'YOUNGO Data Protection Policy',
      slug: 'dataProtection',
    },
    {
      label: 'YOUNGO Membership Policy',
      slug: 'membership',
    },
    {
      label: 'YOUNGO Child Safeguarding Policy',
      slug: 'childSafeguarding',
    },
  ],
}

/**
 * What the platform collects, why, and who can see it.
 * Add any new registration field here in the same change.
 */
export const DATA_CATEGORIES = [
  {
    id: 'operations',
    label: 'Participation and responsibilities',
    fields: [
      'Body memberships, dated assignments and appointment evidence',
      'Work ownership, deadlines, proposals, comments, flags and process history',
    ],
    purpose:
      'Coordinate constituency work and keep an accountable decision record.',
    whoSees:
      'Members of the relevant body; authorised membership reviewers and platform administrators see the records needed for their work. A publisher must separately approve public body information and adopted decisions.',
  },
  {
    id: 'partner-enquiries',
    label: 'Partnership enquiries',
    fields: [
      'Organisation, contact name and email, enquiry message, consent time',
      'Assigned coordinator, follow-up date, review status and approving decision',
    ],
    purpose: 'Respond to collaboration proposals and track their review.',
    whoSees:
      'The assigned Partnerships team. Contact name, email and enquiry message are not included in the public listing. An approved organisation name, summary and website may be listed with its published approving decision.',
  },
  {
    id: 'identity',
    label: 'Who you are',
    fields: ['First and last name', 'Email address', 'Phone number'],
    purpose:
      'To create your account, sign you in, and let contact points reach you about the work you join.',
    whoSees:
      'You, YOUNGO Hub admins, and the Membership Team. Contact points see the name and email of members who join their working group.',
  },
  {
    id: 'eligibility',
    label: 'Whether you are eligible to join',
    fields: ['Date of birth', 'Age band'],
    purpose:
      'YOUNGO membership is for children and youth up to 35. Your date of birth is used to check eligibility and to apply the membership expiry in the Membership Policy §2.2. If it shows you are under 18, the application stops and is not saved. A parent or legal guardian uses a separate pathway instead.',
    whoSees:
      'YOUNGO Hub admins and the Membership Team. Never shown to other members and never returned by Hub search.',
  },
  {
    id: 'guardian',
    label: 'Guardian pathway (only if someone says they are under 18)',
    fields: [
      'Nothing about the young person is stored when they choose Under 18',
      'Guardian name',
      'Guardian email',
      'Whether the adult is the parent or the legal guardian',
      'The adult’s confirmation, and the time it was given',
    ],
    purpose:
      'A safeguarding stop. The normal membership application does not continue, and no Hub account is created. The guardian’s name is how the Membership Team knows who is taking responsibility. The email is how the team writes to the adult rather than to a young person. The relationship records that the request came from a parent or legal guardian. The confirmation is the record that the adult asked for contact. The young person’s name, contact details, date of birth and other application answers are not collected on this pathway.',
    whoSees:
      'The Membership Team, in the membership workspace. Not other members, not working-group contact points, and never Hub search. A request is deleted when the team closes it, or 12 months after it was sent if it is still open.',
  },
  {
    id: 'location',
    label: 'Where you are',
    fields: ['UN region', 'Nationality', 'Country of residence'],
    purpose:
      'To report regional balance across the constituency, to run regionally fair selection processes, and to plan calls across time zones.',
    whoSees:
      'YOUNGO Hub admins and the Membership Team. Reported to the constituency only as aggregate counts, never as a list of individuals.',
  },
  {
    id: 'background',
    label: 'Background information you choose to give',
    fields: [
      'Gender',
      'Minority groups you identify with',
      'Why you want to join',
    ],
    purpose:
      'To understand who the constituency is reaching and who it is not, so inclusion work is based on evidence. These fields are optional except where the form marks them required.',
    whoSees:
      'YOUNGO Hub admins and the Membership Team, as aggregate statistics wherever possible. Never shown to other members and never returned by Hub search.',
  },
  {
    id: 'organisation',
    label: 'Your organisation (only if you register one)',
    fields: [
      'Organisation name, country, website and social links',
      'Mission and activities',
      'Working groups the organisation is interested in',
      'UNFCCC Designated Contact Point and YOUNGO Contact Point details',
    ],
    purpose:
      'To register the organisation as a YOUNGO member and to route UNFCCC-facing requests such as badge and submission support to the right contact.',
    whoSees:
      'YOUNGO Hub admins, the Membership Team, and the organisation’s own seat holders.',
  },
  {
    id: 'account',
    label: 'Your account and activity on the platform',
    fields: [
      'Password (stored only as a cryptographic hash)',
      'Sign-in sessions (stored hashed)',
      'Course completion and score',
      'Working groups you join',
      'Administrative actions, recorded in the governance audit log',
    ],
    purpose:
      'To keep your account secure, to record that you completed the membership course, and to keep an accountable record of role and permission changes.',
    whoSees:
      'Nobody can see your password — it is not stored in a readable form, and administrators cannot recover it. Hub admins can review the governance audit log.',
  },
  {
    id: 'agreements',
    label: 'What you agreed to and when',
    fields: [
      'Membership Policy version you accepted',
      'Code of Conduct, Data Protection, Principles and Conflict of Interest agreements',
      'This Privacy Notice version, and the date you consented to it',
    ],
    purpose:
      'So that both you and YOUNGO have a record of exactly which version of each document you agreed to, and when.',
    whoSees: 'You and YOUNGO Hub admins.',
  },
]

/** The substantive sections of the notice, rendered after the data table. */
export const PRIVACY_SECTIONS = [
  {
    id: 'who',
    heading: 'Who is responsible for your data',
    paragraphs: [
      'YOUNGO — the Children and Youth Constituency of the UNFCCC — is responsible for the personal data collected through the YOUNGO Hub. The platform is operated day to day by the YOUNGO Hub Team, which is accountable to YOUNGO Council.',
      'If you want to reach a person about anything in this notice, email membership@youngoclimate.org. You do not need to give a reason.',
    ],
  },
  {
    id: 'why-consent',
    heading: 'Why we ask for your consent separately',
    paragraphs: [
      'Accepting the Membership Policy tells you what membership in YOUNGO means. It is not the same thing as agreeing to let this platform hold your personal data.',
      'So we ask for those separately. You read this notice, then you give a distinct consent, and we record which version of this notice you consented to and when. If this notice changes in substance, we ask you again rather than assuming your old answer still applies.',
    ],
  },
  {
    id: 'minors',
    heading: 'If you are under 18',
    paragraphs: [
      'If you choose Under 18, or if a date of birth on an application is under 18, the Hub does not continue the normal application and does not create an account. That choice is not saved by itself. No name, email, phone number, date of birth, or other application answer is stored at that point.',
      'The page then asks a parent or legal guardian to send a separate request. That request stores only the guardian’s name, the guardian’s email, whether they are the parent or the legal guardian, their confirmation, and the time. It does not ask for the young person’s application.',
      'The Membership Team can see open requests so they can write to the guardian. Nobody else in the Hub can. Search cannot return them. The team deletes a request when they close it. Any request still open after 12 months is deleted.',
      'A guardian can ask a question or ask for a request to be deleted by emailing membership@youngoclimate.org.',
    ],
  },
  {
    id: 'who-sees',
    heading: 'Who can see your information',
    bullets: [
      {
        label: 'Other members',
        items: [
          'Your name, and the working groups you have joined',
          'Nothing else — not your date of birth, phone number, background information, guardian details, or motivation',
        ],
      },
      {
        label: 'Working group contact points',
        items: [
          'The name and email of members who join their own working group, so they can coordinate the work',
        ],
      },
      {
        label: 'YOUNGO Hub admins and the Membership Team',
        items: [
          'The full member record, in order to verify membership and administer the constituency',
          'If an application is rejected, an identity document and statement you send with an appeal — used only to review that appeal',
          'Never your password — it is stored only as a cryptographic hash and cannot be read or recovered by anyone',
        ],
      },
      {
        label: 'Nobody outside YOUNGO',
        items: [
          'Your data is not sold, rented, or shared with third parties for their own purposes',
          'It is not used for advertising, and there is no advertising or third-party tracking on this platform',
          'It is shared with the UNFCCC secretariat only where you have asked YOUNGO to act for you — for example a badge or submission request — and only what that request needs',
        ],
      },
    ],
  },
  {
    id: 'search',
    heading: 'What the Hub’s search and intelligence features can never reach',
    paragraphs: [
      'The Hub has a search feature that answers questions from YOUNGO’s documented record. It is walled off from personal data by design, not by convention.',
      'Account records, passwords, sessions, guardian details, guardian pathway requests, background and minority information, and personal email and phone fields are excluded from what it can retrieve — for every user, including administrators. Queries against it are logged so that the exclusion can be audited rather than taken on trust.',
    ],
  },
  {
    id: 'retention',
    heading: 'How long your data is kept',
    paragraphs: [
      'While your membership is active, your account stays open and your record is kept up to date.',
      'When membership ends, the adopted Membership Policy already sets the timelines the Hub follows:',
    ],
    bullets: [
      {
        label: 'On the timelines in the Membership Policy',
        items: [
          'Resignation — you email the Membership Team, and you are removed from all YOUNGO services within one month (§2.1)',
          'Expiration — individual membership expires at 35; expired members are removed from YOUNGO services at least monthly (§2.2)',
          'Termination — where membership is terminated under the Code of Conduct, removal is immediate (§2.3)',
        ],
      },
      {
        label: 'What the Hub does on top of that',
        items: [
          'Your Hub account is closed and your personal record deleted when you are removed from YOUNGO services',
          'Guardian details already stored on an older membership record are deleted when that account is closed, or when the member turns 18 and they are no longer needed',
          'New under-18 requests are not membership records. They are deleted when the Membership Team closes them, or 12 months after they were sent if still open, and they do not contain the young person’s application',
          'Dormant accounts that never completed the membership course are deleted after 24 months without a sign-in',
          'The governance audit log keeps a record that an action happened and who took it, because accountability requires it — but not the personal details of the member concerned',
        ],
      },
    ],
  },
  {
    id: 'rights',
    heading: 'What you can ask for',
    paragraphs: [
      'These are yours to exercise at any time, and using them is never held against you.',
    ],
    bullets: [
      {
        label: 'You can ask to',
        items: [
          'See a copy of the data the Hub holds about you',
          'Correct anything that is wrong — the Membership Policy §1.3 already provides for this by email',
          'Delete your account and your data',
          'Withdraw this consent, which closes your Hub account; withdrawing does not by itself end your YOUNGO membership, which is a separate process with the Membership Team',
          'Object to a particular use of your data, or ask for an explanation of it',
          'Raise a concern with YOUNGO Council if you are not satisfied with how the Hub Team answered you',
        ],
      },
    ],
    paragraphsAfter: [
      'Email membership@youngoclimate.org for any of these. The Hub Team aims to answer within 30 days, and will tell you if it needs longer.',
    ],
  },
  {
    id: 'security',
    heading: 'How your data is protected',
    bullets: [
      {
        label: 'In place today',
        items: [
          'Passwords are stored only as cryptographic hashes — administrators cannot see or recover them',
          'Sign-in sessions are stored hashed, in cookies that scripts on the page cannot read',
          'Password reset links are single-use, expire after one hour, and are stored hashed',
          'Access is role-based: contact points, organisation seats, and administrators each see only what their role requires',
          'Role and permission changes are written to a governance audit log',
          'The connection to the platform is encrypted in transit',
        ],
      },
    ],
    paragraphsAfter: [
      'No system is perfectly secure. If a breach affects your personal data, the Hub Team will notify affected members and report to YOUNGO Council without undue delay.',
    ],
  },
  {
    id: 'where',
    heading: 'Where your data is held',
    paragraphs: [
      'The platform and its database are hosted on Railway, a cloud infrastructure provider, which processes the data on YOUNGO’s behalf and under its instructions. Railway does not use YOUNGO member data for its own purposes.',
      'Because the constituency is global, data may be processed outside your own country. Access remains restricted to the roles described above wherever it is hosted.',
    ],
  },
  {
    id: 'changes',
    heading: 'If this notice changes',
    paragraphs: [
      'Every version of this notice carries a version identifier, and the version you consented to is recorded against your account.',
      'If what is collected, why, who can see it, how long it is kept, or who processes it changes, the version is bumped and you are asked to review and consent again. You will not be quietly moved onto new terms.',
      'Any change that affects what personal data is collected goes back to YOUNGO Council before it takes effect.',
    ],
  },
]

/** Consent text stored with the notice version. */
export const CONSENT_STATEMENT =
  'I have read the YOUNGO Hub Privacy Notice and I consent to YOUNGO collecting and using my personal data as it describes.'

/** Summary shown beside the registration consent checkbox. */
export const CONSENT_SUMMARY = [
  'We collect your name, contact details, date of birth, location, and any optional background details you provide.',
  'We use this information to manage your membership, confirm eligibility, and connect you with working groups.',
  'Other members can see your name and working groups. Hub admins and the Membership Team can see your full membership record. Hosting providers process data only for YOUNGO.',
  'We keep your record while your membership is active, then follow the deletion periods in the Membership Policy.',
  'Email membership@youngoclimate.org to ask for a copy, correction, or deletion of your data.',
]
