// Constituency reform decisions, recorded from the Reforms Coordination Team's
// announcements on the Hub. Read-only: these are not body decision processes.
type ReformLink = { label: string; href: string }
type ReformDecision = {
  id: string
  title: string
  status: 'Adopted' | 'Pending'
  statusLine: string
  summary: string
  links: ReformLink[]
}

export const REFORM_DECISIONS: ReformDecision[] = [
  {
    id: 'global-focal-point-mandate-2026-reform',
    title: 'Global Focal Point Mandate (2026 reform)',
    status: 'Adopted',
    statusLine: 'Adopted via DMP, 24 December 2026 02:00 UTC',
    summary:
      'The Reforms Coordination Team submitted a Decision-Making Process (DMP) proposal for the adoption of the Focal Point Mandate and the Election Process Guidelines. The Global Focal Point Mandate was adopted on 24 December 2026 at 02:00 UTC.',
    links: [
      {
        label: 'FP Mandate',
        href: 'https://docs.google.com/document/u/3/d/Example0000000000000000000000000000000000047/edit?tab=t.nms8evdrxxnb',
      },
      {
        label: 'Reforms GroupChat',
        href: 'https://chat.whatsapp.com/Example000000000000015?s=cl&p=a&iam=2',
      },
    ],
  },
  {
    id: 'epg-2026-reforms',
    title: 'EPG 2026 reforms',
    status: 'Adopted',
    statusLine: 'Adopted via DMP, 24 December 2026 02:00 UTC',
    summary:
      'The Reforms Coordination Team submitted a Decision-Making Process (DMP) proposal for the adoption of the Focal Point Mandate and the Election Process Guidelines. The EPG 2026 reforms were adopted on 24 December 2026 at 02:00 UTC.',
    links: [
      {
        label: 'EPG',
        href: 'https://docs.google.com/document/u/3/d/Example0000000000000000000000000000000000048/edit?tab=t.3ub0hrjt4jr2',
      },
      {
        label: 'Reforms GroupChat',
        href: 'https://chat.whatsapp.com/Example000000000000015?s=cl&p=a&iam=2',
      },
    ],
  },
]

export function ReformDecisions() {
  if (!REFORM_DECISIONS.length) return null
  return (
    <section
      className="stack reformDecisions"
      aria-labelledby="reform-decisions"
    >
      <h2 id="reform-decisions">YOUNGO reform decisions</h2>
      <div className="cardGrid">
        {REFORM_DECISIONS.map((d) => (
          <article className="card entityCard" key={d.id} id={'reform-' + d.id}>
            <h3>{d.title}</h3>
            <span
              className={
                d.status === 'Adopted'
                  ? 'chip chip-accent'
                  : 'chip chip-neutral'
              }
            >
              {d.status}
            </span>
            <p className="meta">{d.statusLine}</p>
            <p>{d.summary}</p>
            <ul className="reformDecisionLinks">
              {d.links.map((l) => (
                <li key={l.href}>
                  <a
                    className="inlineLink"
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  )
}
