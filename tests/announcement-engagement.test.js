import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEditableContent } from '../shared/contentValidation.js'
import {
  isEngagementAnnouncement,
  looksLikeUrl,
  announcementView,
} from '../shared/announcementEngagement.js'

const streams = [
  {
    id: 'comms',
    title: 'Digital governance and communications',
    summary: 'Digital assets, and how YOUNGO speaks internally and externally.',
    icon: 'comms',
    chat: {
      label: 'Join WhatsApp',
      url: 'https://chat.whatsapp.com/Example000000000000009?mode=gi_t',
    },
    docs: [
      {
        label: 'Digital asset governance',
        url: 'https://docs.google.com/document/d/Example0000000000000000000000000000000000042/edit',
      },
    ],
  },
  {
    title: 'Finance and resources',
    summary: 'Funding guidelines and the fundraising strategy.',
    icon: 'finance',
    chat: {
      label: 'Join WhatsApp',
      url: 'https://chat.whatsapp.com/Example000000000000010?mode=gi_t',
    },
    docs: [
      {
        label: 'Funding guidelines',
        url: 'https://docs.google.com/document/d/Example0000000000000000000000000000000000045/edit',
      },
    ],
  },
]

function engagementPayload(overrides = {}) {
  return {
    slug: 'after-cop31-join-the-youngo-reforms-team',
    title: 'After COP31: join the YOUNGO Reforms Team',
    body: 'After COP31, the constituency is focusing on reforms and Focal Point elections. The first priority is the FP mandate and the Election mandate.',
    pinned: true,
    ctaUrl:
      'https://drive.google.com/drive/folders/Example00000000000000000000000184',
    ctaLabel: 'Open the Resource Pack',
    layout: 'engagement',
    intro:
      'After COP31, the constituency is focusing on reforms and Focal Point elections. Join a workstream if you have the capacity to contribute.',
    callout: {
      title: 'First priority:',
      body: 'Completing the FP mandate and the Election mandate.',
    },
    streams,
    community: {
      label: 'Reforms community chat',
      url: 'https://chat.whatsapp.com/Example000000000000016',
    },
    pack: {
      label: 'Open the Resource Pack',
      url: 'https://drive.google.com/drive/folders/Example00000000000000000000000184',
    },
    badge: 'FP election timeline & debrief: coming soon',
    ...overrides,
  }
}

test('plain announcements stay banners and ignore unused engagement keys', () => {
  const result = validateEditableContent('announcement', {
    slug: 'registration-update',
    title: 'Registration update',
    body: 'Registration is open for the next onboarding cohort.',
    pinned: true,
  })
  assert.equal(result.ok, true)
  assert.equal(result.value.layout, undefined)
  assert.equal(isEngagementAnnouncement(result.value), false)
})

test('engagement cards validate named actions and drop raw URL labels', () => {
  const ok = validateEditableContent('announcement', engagementPayload())
  assert.equal(ok.ok, true)
  assert.equal(ok.value.layout, 'engagement')
  assert.equal(ok.value.streams.length, 2)
  assert.equal(ok.value.streams[0].chat.label, 'Join WhatsApp')
  assert.equal(ok.value.community.label, 'Reforms community chat')
  assert.equal(isEngagementAnnouncement(ok.value), true)
  assert.equal(looksLikeUrl(ok.value.intro), false)

  const rawLabel = validateEditableContent(
    'announcement',
    engagementPayload({
      streams: [
        {
          ...streams[0],
          docs: [
            {
              label: 'https://docs.google.com/document/d/abc',
              url: 'https://docs.google.com/document/d/abc',
            },
          ],
        },
      ],
    }),
  )
  assert.equal(rawLabel.ok, false)
  assert.match(rawLabel.errors['streams[0].docs[0].label'], /human name/i)
})

test('engagement cards require a chat link and reject addresses in copy', () => {
  const noChat = validateEditableContent(
    'announcement',
    engagementPayload({
      streams: [{ ...streams[0], chat: { label: 'Join WhatsApp', url: '' } }],
    }),
  )
  assert.equal(noChat.ok, false)
  assert.ok(
    noChat.errors['streams[0].chat.url'] || noChat.errors['streams[0].chat'],
  )

  const urlIntro = validateEditableContent(
    'announcement',
    engagementPayload({ intro: 'Read https://example.com for details.' }),
  )
  assert.equal(urlIntro.ok, false)
  assert.match(urlIntro.errors.intro, /web address/i)
})

test('announcementView passes engagement fields through for the home feed', () => {
  const view = announcementView(engagementPayload(), {
    publishedAt: '2026-11-30T10:43:27.663Z',
  })
  assert.equal(view.layout, 'engagement')
  assert.equal(view.pinned, true)
  assert.equal(view.streams[1].title, 'Finance and resources')
  assert.equal(view.badge, 'FP election timeline & debrief: coming soon')
})

const consultations = [
  {
    title: 'Consultation 1',
    startsAt: '2026-12-05T16:00:00.000Z',
    endsAt: '2026-12-05T17:30:00.000Z',
    register: {
      label: 'Register on Zoom',
      url: 'https://sh-se.zoom.us/meeting/register/Example000000000000009',
    },
    eventSlug: 'epg-fp-mandate-reforms-consultation-1',
  },
  {
    title: 'Consultation 2',
    startsAt: '2026-12-06T12:00:00.000Z',
    endsAt: '2026-12-06T13:30:00.000Z',
    registerLabel: 'Register on Zoom',
    registerUrl:
      'https://sh-se.zoom.us/meeting/register/Example000000000000010#/registration',
    eventSlug: 'epg-fp-mandate-reforms-consultation-2',
  },
]

const agenda = [
  'Introduction to the EPG',
  'Review of the proposed changes',
  'General discussions',
]

test('engagement cards can include consultations with register links and an agenda', () => {
  const result = validateEditableContent(
    'announcement',
    engagementPayload({ consultations, agenda }),
  )
  assert.equal(result.ok, true)
  assert.equal(result.value.consultations.length, 2)
  assert.equal(
    result.value.consultations[0].register.url,
    consultations[0].register.url,
  )
  assert.equal(
    result.value.consultations[1].startsAt,
    '2026-12-06T12:00:00.000Z',
  )
  assert.equal(
    result.value.consultations[1].eventSlug,
    'epg-fp-mandate-reforms-consultation-2',
  )
  assert.deepEqual(result.value.agenda, agenda)

  const view = announcementView(result.value)
  assert.equal(view.consultations[0].title, 'Consultation 1')
  assert.equal(view.agenda.length, 3)
})

test('consultation copy cannot include raw URLs and needs a start time', () => {
  const urlTitle = validateEditableContent(
    'announcement',
    engagementPayload({
      consultations: [
        {
          ...consultations[0],
          title: 'https://sh-se.zoom.us/meeting/register/example',
        },
      ],
    }),
  )
  assert.equal(urlTitle.ok, false)
  assert.match(urlTitle.errors['consultations[0].title'], /human name/i)

  const noStart = validateEditableContent(
    'announcement',
    engagementPayload({
      consultations: [{ ...consultations[0], startsAt: '' }],
    }),
  )
  assert.equal(noStart.ok, false)
  assert.match(noStart.errors['consultations[0].startsAt'], /start/i)

  const urlAgenda = validateEditableContent(
    'announcement',
    engagementPayload({
      consultations,
      agenda: ['Read https://example.com'],
    }),
  )
  assert.equal(urlAgenda.ok, false)
  assert.match(urlAgenda.errors['agenda[0]'], /web address/i)
})

test('engagement intro and callout accept labelled links but not raw addresses', () => {
  const linked = validateEditableContent(
    'announcement',
    engagementPayload({
      intro:
        'Read the [EPG draft](https://docs.google.com/document/d/Example0000000000000000000000000000000000048/edit?usp=drivesdk) and add your comments.',
      callout: {
        title: 'First priority:',
        body: 'Comment on the [FP mandate draft](https://docs.google.com/document/d/Example0000000000000000000000000000000000047/edit?usp=drivesdk).',
      },
    }),
  )
  assert.equal(linked.ok, true, JSON.stringify(linked.errors))
  const raw = validateEditableContent(
    'announcement',
    engagementPayload({
      callout: { title: '', body: 'See https://example.com today' },
    }),
  )
  assert.equal(raw.ok, false)
  const unsafe = validateEditableContent(
    'announcement',
    engagementPayload({ intro: 'Click [here](javascript://x) for more info.' }),
  )
  assert.equal(unsafe.ok, false)
})
