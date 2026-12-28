import { WORKING_GROUPS } from './workingGroups.js'

/**
 * Observer filings YOUNGO can make in 2027. The calendar event with the same
 * slug is the activity. The portal close is the working-group deadline.
 * Times are the real portal close, not the 09:00 calendar block.
 */
export const UNFCCC_FILINGS = [
  {
    slug: 'gst2-portal-close-2027',
    title: 'Global stocktake inputs close',
    wg: null,
    owner: 'Policy',
    portalCloseAt: '2027-02-27T23:00:00.000Z',
    draftDueAt: '2027-02-18T22:59:00.000Z',
    signOffAt: '2027-02-22T22:59:00.000Z',
    portalUrl: 'https://submissions.unfccc.int/?cfsid=1543',
    linkLabel: 'Open the portal',
    summary:
      'One constituency input to the second global stocktake. Every working group sends its section to Policy.',
  },
  {
    slug: 'finance-work-programme-portal-close-2027',
    title: 'Finance work programme views close',
    wg: 'finance',
    owner: 'Finance & Markets',
    portalCloseAt: '2027-02-27T23:00:00.000Z',
    draftDueAt: '2027-02-18T22:59:00.000Z',
    signOffAt: '2027-02-22T22:59:00.000Z',
    portalUrl:
      'https://docs.unfccc.int/documents/10000415/files/en/CFWP_DT_cma83.pdf',
    linkLabel: 'Read the mandate',
    summary:
      'Views on topics and organization of the 2027–2028 climate-finance work programme. The portal call is not open yet.',
  },
  {
    slug: 'just-transition-mechanism-portal-close-2027',
    title: 'Just transition mechanism views close',
    wg: 'just-transition',
    owner: 'Just Transition',
    portalCloseAt: '2027-03-15T22:59:00.000Z',
    draftDueAt: '2027-03-05T22:59:00.000Z',
    signOffAt: '2027-03-10T22:59:00.000Z',
    portalUrl:
      'https://docs.unfccc.int/documents/10000418/files/en/UAE%20JTWP_DT_SB653.pdf',
    linkLabel: 'Read the decision',
    summary:
      'Views on the functions and operating arrangements of the just transition mechanism. Not an application for support.',
  },
  {
    slug: 'gender-climate-portal-close-2027',
    title: 'Gender and climate assessment closes',
    wg: 'gender',
    owner: 'Women & Gender',
    portalCloseAt: '2027-03-30T22:00:00.000Z',
    draftDueAt: '2027-03-21T22:59:00.000Z',
    signOffAt: '2027-03-26T22:59:00.000Z',
    portalUrl: 'https://submissions.unfccc.int/?cfsid=1553',
    linkLabel: 'Open the portal',
    summary:
      'National-assessment findings on health, violence against women and girls, and care work. A June evidence call follows this one.',
  },
  {
    slug: 'research-dialogue-themes-2027',
    title: 'Research dialogue themes close',
    wg: 'science',
    owner: 'Science',
    portalCloseAt: '2027-02-28T23:00:00.000Z',
    draftDueAt: '2027-02-19T22:59:00.000Z',
    signOffAt: '2027-02-24T22:59:00.000Z',
    portalUrl: 'https://submissions.unfccc.int/?cfsid=1570',
    linkLabel: 'Open the portal',
    summary:
      'Views on themes for the 19th research dialogue at SBSTA 66. The portal call is open (call 1570) and closes at 00:00 CET on 1 March. The portal title says “eighteenth meeting”; the SBSTA 64 report and the portal issue name say nineteenth.',
  },
  {
    slug: 'gender-workshop-reports-2027',
    title: 'Gender workshop reports close',
    wg: 'gender',
    owner: 'Women & Gender',
    portalCloseAt: '2027-05-30T22:00:00.000Z',
    draftDueAt: '2027-05-20T21:59:00.000Z',
    signOffAt: '2027-05-25T21:59:00.000Z',
    portalUrl: 'https://submissions.unfccc.int/?cfsid=1555',
    linkLabel: 'Open the portal',
    summary:
      'Observer input to the reports of the regional workshops on women’s participation and leadership. Portal call 1555.',
  },
  {
    slug: 'process-efficiency-views-2027',
    title: 'Process efficiency views',
    wg: null,
    owner: 'Policy',
    portalCloseAt: '2027-03-30T22:00:00.000Z',
    portalUrl: 'https://submissions.unfccc.int/?cfsid=1551',
    linkLabel: 'View the portal call',
    summary:
      'SBI 66 call for views on agendas and mandated events. The portal call exists (call 1551) but is not open yet. It closes 31 March 2027.',
  },
  {
    slug: 'observer-admission-views-2027',
    title: 'Observer admission views',
    wg: null,
    owner: 'Policy',
    portalCloseAt: '2027-03-30T22:00:00.000Z',
    portalUrl: 'https://submissions.unfccc.int/?cfsid=1558',
    linkLabel: 'View the portal call',
    summary:
      'SBI 66 call for views on the number of observer organizations. The portal call exists (call 1558) but is not open yet. It closes 31 March 2027.',
  },
  {
    slug: 'scf-forum-2027-views',
    title: '2027 SCF Forum views close',
    wg: 'finance',
    owner: 'Finance & Markets, Technology',
    portalCloseAt: '2027-01-22T22:59:00.000Z',
    portalUrl:
      'https://unfccc.int/sites/default/files/resource/Call%20for%20submissions_2027%20SCF%20Forum_3Nov.pdf',
    linkLabel: 'Read the call',
    summary:
      'Input to the 2027 Standing Committee on Finance Forum on investments and financing for climate technology innovation. Email standingcommittee@unfccc.int; this call is not on the submission portal. Parties and observers. Document page: https://unfccc.int/documents/663750.',
  },
  {
    slug: 'veredas-dialogue-organization-2027',
    title: 'Veredas Dialogue organization views close',
    wg: 'finance',
    owner: 'Finance & Markets',
    portalCloseAt: '2027-02-27T23:00:00.000Z',
    portalUrl: 'https://submissions.unfccc.int/?cfsid=1568',
    linkLabel: 'View the portal call',
    summary:
      'Views on how the Veredas Dialogue on Article 2.1(c) is organized. Open to Parties, observers and other stakeholders. The portal call exists (call 1568) but is not open yet.',
  },
  {
    slug: 'wim-excom-workplan-views-2027',
    title: 'WIM ExCom third workplan views close',
    wg: 'loss-and-damage',
    owner: 'Loss & Damage',
    portalCloseAt: '2027-02-28T22:59:00.000Z',
    portalUrl:
      'https://unfccc.int/sites/default/files/resource/CMA8_10_WIM_JAR_SB65_auv.pdf',
    linkLabel: 'Read the decision',
    summary:
      'Views to inform the Warsaw International Mechanism Executive Committee’s third rolling workplan (2028–2032). Parties, observers and other stakeholders. Source: CMA 8 decision.',
  },
  {
    slug: 'article-6-8-glasgow-committee-11-2027',
    title: 'Article 6.8 workshop topics (11th Glasgow Committee meeting)',
    wg: 'finance',
    owner: 'Finance & Markets',
    portalCloseAt: '2027-03-31T21:59:00.000Z',
    portalUrl:
      'https://unfccc.int/sites/default/files/resource/CMA8_16c_Article6.8_AUV.pdf',
    linkLabel: 'Read the decision',
    summary:
      'Topics for the non-market approaches workshop at the 11th meeting of the Glasgow Committee on Non-market Approaches. Parties and observers. Source: CMA 8 decision.',
  },
  {
    slug: 'trade-climate-dialogue-sb66-2027',
    title: 'Trade and climate dialogue topics close',
    wg: 'finance',
    owner: 'Finance & Markets',
    portalCloseAt: '2027-05-02T22:00:00.000Z',
    portalUrl: 'https://submissions.unfccc.int/?cfsid=1571',
    linkLabel: 'Open the portal',
    summary:
      'Possible topics for the UNFCCC Dialogue on Trade and Climate Change at SB66. Parties and observers. Portal call 1571 is open and closes at 00:00 CEST on 3 May.',
  },
  {
    slug: 'gender-evidence-base-a35-2027',
    title: 'Gender evidence base (A.3.5) closes',
    wg: 'gender',
    owner: 'Women & Gender',
    portalCloseAt: '2027-06-29T22:00:00.000Z',
    portalUrl: 'https://submissions.unfccc.int/?cfsid=1556',
    linkLabel: 'Open the portal',
    summary:
      'Gender Action Plan activity A.3.5: evidence on gender and climate change, including multidimensional factors and examples of engaging men and boys. Portal call 1556 is open.',
  },
  {
    slug: 'article-6-8-glasgow-committee-12-2027',
    title: 'Article 6.8 workshop topics (12th Glasgow Committee meeting)',
    wg: 'finance',
    owner: 'Finance & Markets',
    portalCloseAt: '2027-08-31T21:59:00.000Z',
    portalUrl:
      'https://unfccc.int/sites/default/files/resource/CMA8_16c_Article6.8_AUV.pdf',
    linkLabel: 'Read the decision',
    summary:
      'Topics for the non-market approaches workshop at the 12th meeting of the Glasgow Committee on Non-market Approaches. Parties and observers. Source: CMA 8 decision.',
  },
  {
    slug: 'mitigation-work-programme-sb66',
    title: 'Mitigation work programme returns at SB66',
    wg: 'mitigation',
    owner: 'Mitigation',
    summary:
      'Not agreed in Antalya. It returns at SB66 with no submission date yet.',
  },
  {
    slug: 'response-measures-sb66',
    title: 'Response measures dialogue views close',
    wg: 'mitigation',
    owner: 'Mitigation',
    portalCloseAt: '2027-03-14T23:00:00.000Z',
    portalUrl: 'https://submissions.unfccc.int/?cfsid=1572',
    linkLabel: 'Open the portal',
    summary:
      'Views on possible topics for the 2027 global dialogue on the impacts of implementing response measures. Open to Parties, observers and non-Party stakeholders. Portal call 1572.',
  },
  {
    slug: 'ace-action-plan-sb66',
    title: 'ACE action plan returns at SB66',
    wg: 'ace',
    owner: 'ACE',
    summary:
      'The 2027–2031 action plan was not adopted. It returns at SB66 with no submission date yet.',
  },
  {
    slug: 'adaptation-framework-review-portal-close-2027',
    title: 'Adaptation framework review views close',
    wg: 'adaptation',
    owner: 'Adaptation',
    portalCloseAt: '2027-09-30T21:59:00.000Z',
    draftDueAt: '2027-09-20T21:59:00.000Z',
    signOffAt: '2027-09-25T21:59:00.000Z',
    portalUrl:
      'https://docs.unfccc.int/documents/10000409/files/en/cma2026_L18E.pdf',
    linkLabel: 'Read the text',
    summary:
      'Observer views on the scope of the resilience-framework review. Confirm the oral amendments before the draft hardens.',
  },
]

const GROUP_BY_SLUG = new Map(
  WORKING_GROUPS.map((group) => [group.slug, group]),
)

/** Catalogue including past and undated filings. A matching calendar event supplies the live title and link. */
export function listFilingsWithDates(events = []) {
  const bySlug = new Map(
    (events || [])
      .filter((event) => event?.slug)
      .map((event) => [event.slug, event]),
  )
  return UNFCCC_FILINGS.map((row) => {
    const event = bySlug.get(row.slug) || null
    const group = row.wg ? GROUP_BY_SLUG.get(row.wg) : null
    return {
      slug: row.slug,
      title: event?.title || row.title,
      summary: row.summary,
      owner: row.owner,
      deadlineAt: row.portalCloseAt || null,
      draftDueAt: row.draftDueAt || null,
      signOffAt: row.signOffAt || null,
      portalUrl: event?.meetingUrl || row.portalUrl || null,
      linkLabel: row.linkLabel || null,
      calendarHref:
        event || row.portalCloseAt?.includes('T')
          ? `/calendar/${row.slug}`
          : null,
      wg: group ? { slug: group.slug, name: group.name } : null,
    }
  })
}

export function listOpenFilings(events = [], now = new Date()) {
  const nowMs = new Date(now).getTime()
  return listFilingsWithDates(events)
    .filter((row) => !row.deadlineAt || Date.parse(row.deadlineAt) > nowMs)
    .sort((a, b) => {
      if (!a.deadlineAt && !b.deadlineAt) return 0
      if (!a.deadlineAt) return 1
      if (!b.deadlineAt) return -1
      return Date.parse(a.deadlineAt) - Date.parse(b.deadlineAt)
    })
}
