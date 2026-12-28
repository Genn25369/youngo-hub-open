/** Placeholder board kept after COY21. It is not the official programme. */

export const COY21_PROGRAMME = {
  slug: 'coy21',
  title: 'COY21 programme',
  theme: 'Climate on Every Coast',
  status: 'placeholder',
  statusLabel: 'COY21 has concluded',
  note: 'COY21 met 5–7 November 2026 in Antalya. This board was a Hub placeholder and is not the official programme. The archive is on climatecoy.com.',
  sourceUrl: 'https://climatecoy.com/history/coy21',
  days: [
    {
      id: 'day-1',
      label: 'Day 1',
      date: '2026-11-05',
      dateLabel: 'Thu 5 Nov',
      sessions: [
        {
          id: 'd1-open',
          time: '09:00',
          title: 'Opening & welcome',
          track: 'Plenary',
          place: 'TBC',
          status: 'tbc',
        },
        {
          id: 'd1-orient',
          time: '11:00',
          title: 'Orientation & Hub alerts walkthrough',
          track: 'Capacity building',
          place: 'TBC',
          status: 'tbc',
        },
        {
          id: 'd1-gys',
          time: '14:00',
          title: 'Global Youth Statement working sessions',
          track: 'Policy',
          place: 'TBC',
          status: 'tbc',
        },
        {
          id: 'd1-culture',
          time: '18:00',
          title: 'Cultural exchange / evening programme',
          track: 'Community',
          place: 'TBC',
          status: 'tbc',
        },
      ],
    },
    {
      id: 'day-2',
      label: 'Day 2',
      date: '2026-11-06',
      dateLabel: 'Fri 6 Nov',
      sessions: [
        {
          id: 'd2-skills',
          time: '09:00',
          title: 'Skill-building workshops',
          track: 'Workshops',
          place: 'TBC',
          status: 'tbc',
        },
        {
          id: 'd2-negotiate',
          time: '13:00',
          title: 'Regional priorities & negotiation practice',
          track: 'Policy',
          place: 'TBC',
          status: 'tbc',
        },
        {
          id: 'd2-partner',
          time: '16:00',
          title: 'Knowledge partner / side sessions',
          track: 'Sessions',
          place: 'TBC',
          status: 'tbc',
        },
        {
          id: 'd2-surprise',
          time: 'TBC',
          title: 'Surprise / extra evening event slot',
          track: 'Live ops',
          place: 'TBC',
          status: 'tbc',
        },
      ],
    },
    {
      id: 'day-3',
      label: 'Day 3',
      date: '2026-11-07',
      dateLabel: 'Sat 7 Nov',
      sessions: [
        {
          id: 'd3-gys-final',
          time: '09:00',
          title: 'GYS finalisation',
          track: 'Policy',
          place: 'TBC',
          status: 'tbc',
        },
        {
          id: 'd3-cop',
          time: '13:00',
          title: 'COP31 preparation & handover briefing',
          track: 'Advocacy',
          place: 'TBC',
          status: 'tbc',
        },
        {
          id: 'd3-close',
          time: '16:00',
          title: 'Closing plenary',
          track: 'Plenary',
          place: 'TBC',
          status: 'tbc',
        },
      ],
    },
  ],
}

export function coyProgramme() {
  return COY21_PROGRAMME
}
