// Plain-language background for each negotiation track, written for someone
// new to the working group. Facts come from the cited decisions; the
// generator adds the latest session outcomes from the Negotiations MCP and
// web research on top. Update the "asOf" note when a profile is revised.

export const SESSIONS = Object.freeze({
  last: {
    label: 'COP31',
    detail:
      'COP31 in Antalya, Türkiye (9–22 November 2026), held together with the subsidiary bodies SBSTA 65 and SBI 65',
    short: 'COP31 (Antalya, November 2026)',
  },
  next: {
    label: 'SB66',
    detail:
      'the 66th sessions of the subsidiary bodies (SB66) in Bonn, 7–17 June 2027',
    short: 'SB66 (Bonn, 7–17 June 2027)',
  },
  cop: {
    label: 'COP32',
    detail: 'COP32 in Addis Ababa, Ethiopia (8–19 November 2027)',
    short: 'COP32 (Addis Ababa, 8–19 November 2027)',
  },
})

export const GLOSSARY = Object.freeze({
  COP: 'Conference of the Parties, the yearly UN climate summit.',
  CMA: 'The meeting of the Parties to the Paris Agreement, held alongside the COP.',
  SB: 'Subsidiary bodies: SBSTA (science and technology advice) and SBI (implementation). They meet every June in Bonn and again at the COP.',
  Parties: 'The countries that have signed the UN climate treaties.',
  YOUNGO: 'The official children and youth constituency of the UNFCCC.',
})

export const PROFILES = Object.freeze({
  adaptation: {
    wgSlug: 'adaptation',
    wgName: 'Adaptation',
    trackName: 'Adaptation',
    sourceTracks: ['Adaptation'],
    title: 'Adaptation negotiations briefing',
    sources: {
      uaeFramework: {
        label:
          'Decision 2/CMA.5, UAE Framework for Global Climate Resilience (COP28, 2023)',
        url: 'https://unfccc.int/documents/637073',
        kind: 'decision',
      },
      belemGga: {
        label:
          'Decision 12/CMA.7, Global goal on adaptation (COP30, Belém, 2025)',
        url: 'https://unfccc.int/sites/default/files/resource/cma2025_19a02E.pdf',
        kind: 'decision',
      },
      ggaCop31: {
        label:
          'Global goal on adaptation decision adopted at CMA 8 (FCCC/PA/CMA/2026/L.18, advance version)',
        url: 'https://docs.unfccc.int/documents/10000409/files/en/GGA_DT_SB653.pdf',
        kind: 'decision',
      },
      ldcCop31: {
        label:
          'Matters relating to the least developed countries, decision adopted at COP31 (FCCC/CP/2026/L.7)',
        url: 'https://docs.unfccc.int/documents/10000389/files/en/LDCs_DT_COP31_DD.pdf',
        kind: 'decision',
      },
      enb: {
        label:
          'Earth Negotiations Bulletin, COP31 summary report, adaptation section',
        url: 'https://enb.iisd.org/antalya-un-climate-change-conference-cop31-summary',
        kind: 'reporting',
      },
      carbonBrief: {
        label:
          'Carbon Brief, COP31: Key outcomes agreed at the UN climate talks in Antalya',
        url: 'https://www.carbonbrief.org/cop31-key-outcomes-agreed-at-the-un-climate-talks-in-antalya',
        kind: 'reporting',
      },
      unfcccNews: {
        label:
          'UN Climate Change news, COP31 closing press release (23 November 2026)',
        url: 'https://unfccc.int/news/cop31-delivers-important-progress-across-negotiations-and-action-agenda-advancing-implementation-but',
        kind: 'official',
      },
      gys: {
        label:
          'Global Youth Statement at COP31: outcomes comparison (YOUNGO Hub)',
        url: 'https://gys.youngohub.org/cop31.html',
        kind: 'youth',
      },
      sb66: {
        label: 'UNFCCC, first sessional period 2027 (SB66 dates)',
        url: 'https://unfccc.int/conference/first-sessional-period-2027',
        kind: 'official',
      },
    },
    introduction: [
      {
        text: 'Adaptation is about helping people, communities and ecosystems cope with climate impacts that are already happening, such as heat, floods, drought and sea-level rise. In the UN climate talks, the Adaptation working group follows several linked agenda items: the global goal on adaptation (GGA), national adaptation plans (NAPs), support for the least developed countries (LDCs), the Adaptation Committee and guidance on adaptation communications.',
        cites: [],
      },
      {
        text: 'The global goal on adaptation comes from Article 7 of the Paris Agreement: to enhance adaptive capacity, strengthen resilience and reduce vulnerability. In 2023, COP28 in Dubai adopted the UAE Framework for Global Climate Resilience, which gives the goal seven thematic targets (for example water, food, health and ecosystems) and four targets for the adaptation cycle, from assessing risks to monitoring progress.',
        cites: ['uaeFramework'],
      },
      {
        text: 'At COP30 in Belém (2025), Parties adopted 59 Belém Adaptation Indicators to measure progress towards those targets. The indicators are voluntary, and countries cannot be required to use them to get funding. The same decision recognised the contributions of children, youth, Indigenous Peoples and local communities to adaptation, and the importance of intergenerational equity. It also launched the Baku Adaptation Roadmap, a series of workshops on putting the framework into practice.',
        cites: ['belemGga'],
      },
      {
        text: 'Where things stand: the goals and indicators are agreed, and the work has moved to making them usable. That means better methods and data for the indicators, and turning plans into funded action. Money is the biggest open question. COP30 called for efforts to at least triple adaptation finance by 2035, but no baseline or figure has been agreed.',
        cites: ['belemGga', 'carbonBrief'],
      },
    ],
    lastSession: [
      {
        text: 'Global goal on adaptation: Parties adopted a decision that sets up a technical task force of experts to improve the data descriptions (metadata) and methods behind the Belém Adaptation Indicators. Experts are nominated through the UN regional groups, with six per group plus three each from the LDCs and small island developing States. Nominations are due by 28 February 2027. The task force works until SB67 in November 2027 and presents early findings at an event during SB66.',
        cites: ['ggaCop31', 'enb'],
      },
      {
        text: 'The same decision invites countries to share, until 31 August 2027, their experience of voluntarily testing the indicators. It also asks for a virtual technical dialogue, open to observers, by August 2027. It invites Parties and observers to send views on how the UAE Framework should be reviewed, by 30 September 2027. The decision encourages Parties, when nominating experts, to consider expertise on the cross-cutting issues, including children and youth. It does not reserve a seat for young people.',
        cites: ['ggaCop31', 'gys'],
      },
      {
        text: 'Least developed countries: COP31 and CMA 8 adopted decisions that set up an LDC national adaptation plan implementation platform under the LDC Expert Group. It is meant to help LDCs get technical help and finance to carry out their plans.',
        cites: ['ldcCop31', 'enb', 'carbonBrief'],
      },
      {
        text: 'What stayed unresolved: talks on national adaptation plans, adaptation communications and the review of the Adaptation Committee ended with procedural conclusions only, so no substantive agreement was reached. The NAPs item continues at SB66 on the basis of an informal note from this session. Adaptation communications will be discussed at SB66 in an informal discussion that is open to non-Party stakeholders. Adaptation finance was argued over, including a proposed USD 120 billion figure for tripling it, but no figure was agreed. The overarching "Antalya Pact" was not adopted.',
        cites: ['enb', 'carbonBrief', 'unfcccNews'],
      },
    ],
    nextSession: [
      {
        text: 'At SB66 in Bonn (7–17 June 2027), expect the NAPs item to resume, the informal discussion on adaptation communications, and the event where the new indicators task force presents its early findings. The review of the Adaptation Committee was deferred to SB66. The official SB66 agendas will be published about six weeks before the session.',
        cites: ['enb', 'ggaCop31', 'sb66'],
      },
      {
        text: "On the road to COP32 in Addis Ababa (November 2027), the task force must deliver its factsheets and technical report at least four weeks before CMA 9. The synthesis of countries' indicator-testing experience is due by 30 September 2027. Both feed the CMA 9 discussions.",
        cites: ['ggaCop31'],
      },
    ],
    actions: [
      {
        title:
          'Prepare a YOUNGO submission on testing the Belém Adaptation Indicators',
        detail:
          'Countries can share testing experience on a rolling basis until 31 August 2027. Collect youth-led examples of tracking adaptation, especially for children and young people, and agree whether YOUNGO sends its own input.',
        due: '2027-08-31',
        cites: ['ggaCop31'],
      },
      {
        title: 'Push for young experts in the indicators task force',
        detail:
          'Nominations close on 28 February 2027 and go through the UN regional groups. Ask national focal points and regional groups to consider young experts, since the decision encourages expertise on cross-cutting issues such as children and youth.',
        due: '2027-02-28',
        cites: ['ggaCop31', 'gys'],
      },
      {
        title: 'Suggest workshop topics for the Baku Adaptation Roadmap',
        detail:
          'Parties were invited to send further submissions on workshops by 28 February 2027. The SB Chairs choose topics from these views. Share youth priorities with supportive Parties.',
        due: '2027-02-28',
        cites: ['ggaCop31'],
      },
      {
        title:
          'Plan for SB66: NAPs, adaptation communications and the task force event',
        detail:
          "Draft the working group's position on national adaptation plans before SB66. Prepare to speak in the informal discussion on adaptation communications, which is open to non-Party stakeholders, and attend the task force event.",
        due: '2027-06-07',
        cites: ['enb', 'ggaCop31'],
      },
      {
        title: 'Draft views on reviewing the UAE Framework',
        detail:
          'Parties and observers can submit views on the scope of the review by 30 September 2027. Start collecting input on how children and youth should be reflected.',
        due: '2027-09-30',
        cites: ['ggaCop31'],
      },
      {
        title: 'Keep adaptation finance on the agenda',
        detail:
          'No baseline or figure for tripling adaptation finance by 2035 was agreed. Coordinate with the Finance working group on youth asks ahead of COP32.',
        due: null,
        cites: ['carbonBrief', 'ggaCop31'],
      },
    ],
    adoptedSymbols: ['CMA/2026/L.18', 'CP/2026/L.7', 'CMA/2026/L.11'],
    newsTerms:
      /adapt|resilien|global goal on adaptation|\bGGA\b|national adaptation/i,
    submissionTerms: /adapt|GGA|NAP\b/i,
  },

  'just-transition': {
    wgSlug: 'just-transition',
    wgName: 'Just Transition',
    trackName: 'Just Transition',
    sourceTracks: ['Just Transition'],
    title: 'Just transition negotiations briefing',
    sources: {
      cma5Jtwp: {
        label:
          'Decision 3/CMA.5, UAE just transition work programme (COP28, 2023)',
        url: 'https://unfccc.int/documents/637073',
        kind: 'decision',
      },
      belemJtwp: {
        label:
          'Decision 2/CMA.7, UAE just transition work programme (COP30, Belém, 2025)',
        url: 'https://unfccc.int/sites/default/files/resource/cma2025_19a01E.pdf',
        kind: 'decision',
      },
      sb64Jtwp: {
        label:
          'SBI 64 session report, just transition work programme conclusions (June 2026)',
        url: 'https://unfccc.int/sites/default/files/resource/sbi2026_15_adv.pdf',
        kind: 'report',
      },
      jtwpCop31: {
        label:
          'UAE just transition work programme decision adopted at CMA 8 (FCCC/PA/CMA/2026/L.24, advance version)',
        url: 'https://docs.unfccc.int/documents/10000418/files/en/cma2026_L24E.pdf',
        kind: 'decision',
      },
      enb: {
        label:
          'Earth Negotiations Bulletin, COP31 summary report, just transition',
        url: 'https://enb.iisd.org/antalya-un-climate-change-conference-cop31-summary',
        kind: 'reporting',
      },
      carbonBriefFood: {
        label:
          'Carbon Brief, COP31: Key outcomes for food, forests, oceans and nature',
        url: 'https://www.carbonbrief.org/cop31-key-outcomes-for-food-forests-oceans-and-nature-at-the-un-climate-talks-in-antalya',
        kind: 'reporting',
      },
      japan: {
        label:
          'Ministry of Foreign Affairs of Japan, outcomes of COP31, CMA8, SBSTA65 and SBI65',
        url: 'https://www.mofa.go.jp/ic/ch/pagewe_000001_00477.html',
        kind: 'reporting',
      },
      sb66: {
        label: 'UNFCCC, first sessional period 2027 (SB66 dates)',
        url: 'https://unfccc.int/conference/first-sessional-period-2027',
        kind: 'official',
      },
    },
    introduction: [
      {
        text: 'A just transition means moving to a low-emission, climate-resilient economy in a way that is fair: protecting workers and communities, creating decent jobs, and leaving no one behind. In the UN climate talks, this is handled mainly through the United Arab Emirates just transition work programme (JTWP). The Just Transition working group follows the JTWP and, more recently, the just transition mechanism.',
        cites: [],
      },
      {
        text: 'The work programme was set up at COP27 (2022) and given its current form at COP28 in Dubai (2023). It holds dialogues twice a year where countries, observers and experts share experience. It also holds a yearly high-level ministerial round table. It does not prescribe policies to countries.',
        cites: ['cma5Jtwp', 'belemJtwp'],
      },
      {
        text: 'At COP30 in Belém (2025), Parties decided to develop a just transition mechanism. Its purpose is to strengthen international cooperation, technical assistance, capacity-building and knowledge-sharing for equitable, inclusive just transitions. At SB64 in Bonn (June 2026), the subsidiary bodies started discussing how to make the mechanism operational. They also agreed the terms of reference for reviewing the work programme.',
        cites: ['belemJtwp', 'sb64Jtwp'],
      },
      {
        text: 'Where things stand: the work programme has built a shared understanding of just transitions, but Parties agreed there is room to make it more practical. The big open question is how the new mechanism will work: its functions, how it is governed and how it relates to the work programme.',
        cites: ['jtwpCop31'],
      },
    ],
    lastSession: [
      {
        text: 'CMA 8 adopted a decision on the just transition work programme. It continues the work programme for three more years. Its effectiveness will be reviewed at CMA 11 (November 2029), which will then decide whether to continue it or fold it into the just transition mechanism. The decision lists improvements, such as more inclusive dialogues, clearer topics and closer links with the ministerial round table.',
        cites: ['jtwpCop31', 'japan'],
      },
      {
        text: 'On the mechanism, Parties agreed to make it operational in phases. They asked the subsidiary bodies at SB66 (June 2027) to develop its functions, modalities and operational arrangements, and to recommend a draft decision for adoption at CMA 9 (November 2027). Parties and non-Party stakeholders, which includes YOUNGO, are invited to submit views on these questions by 15 March 2027. The SB Chairs may also hold informal work before SB66.',
        cites: ['jtwpCop31', 'enb'],
      },
      {
        text: 'The decision recognises key messages from the fifth dialogue (food security, agriculture and oceans) and the sixth dialogue (industry). It highlights the role of women and youth in industrial just transitions, including in decision-making. Its preamble names the rights of children and intergenerational equity.',
        cites: ['jtwpCop31'],
      },
      {
        text: 'What stayed unresolved: Parties disagreed on how the mechanism should be governed, for example whether it should have a two-tier structure. They also disagreed on how long the work programme should last. Governance was left for the SB66 discussions. The overarching "Antalya Pact" was not adopted.',
        cites: ['enb', 'carbonBriefFood'],
      },
    ],
    nextSession: [
      {
        text: 'At SB66 in Bonn (7–17 June 2027), the subsidiary bodies have to develop the functions, modalities and operational arrangements of the just transition mechanism, and prepare a draft decision for CMA 9. Expect debate on governance and on how the mechanism relates to the work programme. Informal intersessional work may happen before SB66.',
        cites: ['jtwpCop31', 'sb66'],
      },
      {
        text: 'On the road to COP32 in Addis Ababa (November 2027), CMA 9 is expected to consider and adopt the decision on the mechanism. The next dialogues under the continued work programme will follow the improved arrangements agreed at COP31.',
        cites: ['jtwpCop31'],
      },
    ],
    actions: [
      {
        title: 'Write a YOUNGO submission on the just transition mechanism',
        detail:
          'Non-Party stakeholders are invited to submit views on the functions, modalities and operational arrangements of the mechanism by 15 March 2027 through the UNFCCC submission portal. Propose how young people, workers and communities can take part, and what support the mechanism should offer.',
        due: '2027-03-15',
        cites: ['jtwpCop31'],
      },
      {
        title: 'Agree the working group position before SB66',
        detail:
          "Hold a position call to agree youth asks on the mechanism's governance and functions, and on youth participation in the continued work programme.",
        due: '2027-05-15',
        cites: ['jtwpCop31'],
      },
      {
        title: 'Follow any informal intersessional work',
        detail:
          'The SB Chairs were invited to consider informal work before SB66, including through the work programme dialogues. Watch for announcements and ask the YOUNGO focal points how observers can join.',
        due: null,
        cites: ['jtwpCop31'],
      },
      {
        title: 'Engage Parties and allies',
        detail:
          'Share the submission with Parties that support strong participation rights, and coordinate with trade unions, Indigenous Peoples and other constituencies that follow this track.',
        due: null,
        cites: ['enb'],
      },
      {
        title: 'Use the dialogue key messages',
        detail:
          'The COP31 decision recognises key messages on food, agriculture, oceans and industry, including the role of women and youth. Use them in advocacy and in the Global Youth Statement.',
        due: null,
        cites: ['jtwpCop31'],
      },
    ],
    adoptedSymbols: ['CMA/2026/L.24'],
    newsTerms: /just transition|workers|labour|labor/i,
    submissionTerms: /just transition/i,
  },
})

export function profileFor(wgSlug) {
  return PROFILES[wgSlug] || null
}
