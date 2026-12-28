/** Headline counts from the public GYS outcomes brief. The full table stays on that page. */
export const GYS_COP31_OUTCOMES = {
  href: 'https://gys.youngohub.org/cop31.html',
  updated: '26 November 2026',
  closed: '22 November 2026',
  lead: 'Parties closed COP31 without agreement on the Antalya Pact. Adopted just transition and adaptation decisions recognise roles for young people. The draft climate education plan returns to negotiations at SB66.',
  stats: [
    { value: '13/25', label: 'In adopted text, wholly or in part' },
    { value: '1/25', label: 'Reflected as stated' },
    { value: '6/25', label: 'In a final draft only' },
    { value: '6/25', label: 'Not reflected' },
  ],
  total: 25,
  /** The same 25 asks split into exclusive groups: 1 + 12 = the 13 in adopted text. */
  categories: [
    { key: 'stated', count: 1, label: 'Reflected as stated' },
    { key: 'partial', count: 12, label: 'In adopted text, in part' },
    { key: 'draft', count: 6, label: 'In a final draft only' },
    { key: 'missing', count: 6, label: 'Not reflected' },
  ],
  landed: 13,
  nextStep: 'The draft climate education plan returns at SB66.',
}
