// Working groups that follow UNFCCC negotiation tracks, and the agenda items
// each one covers. Every WG listed here can receive agent-submitted briefings.
// Agenda item numbers differ between sessions, so items are named, not numbered.

export const NEGOTIATION_WG_TRACKS = Object.freeze([
  {
    wgSlug: 'ace',
    wgName: 'ACE',
    track: 'Action for Climate Empowerment (ACE)',
    mcpTracks: ['ACE'],
    agendaItems: [
      'Action for Climate Empowerment (Glasgow work programme on ACE)',
      'Review of the Glasgow work programme and its action plan',
    ],
    searchTerms: ['Action for Climate Empowerment', 'ACE', 'climate education'],
  },
  {
    wgSlug: 'adaptation',
    wgName: 'Adaptation',
    track: 'Adaptation',
    mcpTracks: ['Adaptation'],
    agendaItems: [
      'Global goal on adaptation (UAE Framework, Belém Adaptation Indicators, Baku Adaptation Roadmap)',
      'National adaptation plans',
      'Matters relating to the least developed countries (national adaptation plans)',
      'Report of the Adaptation Committee',
      'Adaptation communications',
    ],
    searchTerms: [
      'adaptation',
      'global goal on adaptation',
      'national adaptation plans',
    ],
  },
  {
    wgSlug: 'agriculture',
    wgName: 'Food & Agriculture',
    track: 'Agriculture and food security',
    mcpTracks: ['Agriculture and food security'],
    agendaItems: [
      'Sharm el-Sheikh joint work on implementation of climate action on agriculture and food security',
    ],
    searchTerms: ['agriculture', 'food security', 'Sharm el-Sheikh joint work'],
  },
  {
    wgSlug: 'finance',
    wgName: 'Finance & Markets',
    track: 'Climate finance and Article 6',
    mcpTracks: ['Finance', 'Article 6'],
    agendaItems: [
      'New collective quantified goal on climate finance (follow-up)',
      'Long-term climate finance',
      'Matters relating to the Standing Committee on Finance',
      'Report of the Green Climate Fund, the Global Environment Facility, the Adaptation Fund and the Fund for responding to Loss and Damage',
      'Matters relating to Article 6 of the Paris Agreement (6.2, 6.4 and 6.8)',
    ],
    searchTerms: [
      'climate finance',
      'Article 6',
      'new collective quantified goal',
      'carbon markets',
    ],
  },
  {
    wgSlug: 'just-transition',
    wgName: 'Just Transition',
    track: 'Just transition',
    mcpTracks: ['Just Transition'],
    agendaItems: [
      'United Arab Emirates just transition work programme',
      'Just transition mechanism',
    ],
    searchTerms: ['just transition', 'just transition mechanism', 'workers'],
  },
  {
    wgSlug: 'mitigation',
    wgName: 'Mitigation',
    track: 'Mitigation',
    // The Negotiations MCP files the NDC synthesis report under Transparency,
    // response measures under Just Transition, and the global stocktake under
    // its own track. Article 6 stays with Finance & Markets.
    mcpTracks: [
      'Mitigation',
      'Global stocktake',
      'Transparency',
      'Just Transition',
    ],
    // Only keep documents from the shared MCP tracks that are about this WG.
    mcpTitleFilters: {
      Transparency: 'nationally determined contribution|NDC',
      'Just Transition': 'response measures',
    },
    agendaItems: [
      'Sharm el-Sheikh mitigation ambition and implementation work programme',
      'Global stocktake follow-up, including the annual global stocktake dialogue and the UAE dialogue on implementing the global stocktake outcomes (mitigation elements)',
      'Nationally determined contributions under Article 4 of the Paris Agreement, including the NDC synthesis report',
      'Matters relating to the forum on the impact of the implementation of response measures',
    ],
    searchTerms: [
      'mitigation',
      'mitigation work programme',
      'nationally determined contributions',
      'NDC synthesis report',
      'response measures',
    ],
  },
  {
    wgSlug: 'technology',
    wgName: 'Technology',
    track: 'Technology',
    mcpTracks: ['Technology'],
    agendaItems: [
      'Joint annual report of the Technology Executive Committee and the Climate Technology Centre and Network',
      'Technology implementation programme',
      'Poznan strategic programme on technology transfer',
      'Linkages between the Technology Mechanism and the Financial Mechanism',
    ],
    searchTerms: [
      'climate technology',
      'Technology Mechanism',
      'Climate Technology Centre and Network',
    ],
  },
])

export function negotiationTrackFor(wgSlug) {
  return NEGOTIATION_WG_TRACKS.find((t) => t.wgSlug === wgSlug) || null
}
