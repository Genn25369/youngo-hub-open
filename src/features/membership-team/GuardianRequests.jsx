import { TbShieldCheck as ShieldCheck } from 'react-icons/tb'
import { Button, Empty, ErrorCard, Section } from '../../components/ui.jsx'
import { RELATIONSHIP_LABELS } from './labels.js'

export function GuardianRequests({ enquiries, busyId, error, onClose }) {
  return (
    <Section label="Guardian requests (under 18)">
      <p className="meta">
        These are not membership applications. Choosing Under 18 does not create
        an account and does not store the young person’s name, contact details,
        or date of birth. An open request has only the guardian’s name, email,
        relationship, and confirmation. Closing it deletes that record. Requests
        still open after 12 months are deleted automatically.
      </p>
      {error && <ErrorCard message={error} />}
      {!enquiries.length ? (
        <Empty
          icon={ShieldCheck}
          title="No open guardian requests"
          body="New requests from guardians appear here."
        />
      ) : (
        <div className="stackSm">
          {enquiries.map((enquiry) => {
            const nameId = `guardian-${enquiry.id}-name`
            return (
              <article
                key={enquiry.id}
                className="card cardTight membershipQueueCard"
                aria-labelledby={nameId}
              >
                <div className="queueRow">
                  <div>
                    <strong id={nameId}>{enquiry.guardianName}</strong>
                    <p className="meta">
                      {enquiry.guardianEmail} ·{' '}
                      {RELATIONSHIP_LABELS[enquiry.relationship] ||
                        enquiry.relationship}
                    </p>
                    <p className="metaMuted">{enquiry.consentStatement}</p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    sm
                    disabled={busyId === enquiry.id}
                    aria-describedby={nameId}
                    onClick={() => onClose(enquiry.id)}
                  >
                    {busyId === enquiry.id ? 'Deleting…' : 'Close and delete'}
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </Section>
  )
}
