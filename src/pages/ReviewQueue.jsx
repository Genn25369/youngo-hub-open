import { TbInbox as ReviewIcon } from 'react-icons/tb'
import { PageHeader } from '../components/ui.jsx'
import { PageSectionNav } from '../components/PageSectionNav.jsx'
import { FeedbackQueue } from '../components/FeedbackQueue.jsx'
import { OpportunityReview } from '../components/OpportunityReview.jsx'
import { NgoRequestInbox } from '../components/NgoRequestInbox.jsx'

const VIEWS = {
  opportunities: OpportunityReview,
  requests: NgoRequestInbox,
}

export function ReviewQueue({ slug }) {
  const View = VIEWS[slug] || FeedbackQueue
  return (
    <div className="reviewDesk">
      <PageHeader
        icon={ReviewIcon}
        title="Review queue"
        description="Triage improvement tickets from every page and section, review organisation postings, and answer organisation requests."
      >
        <PageSectionNav section="review" />
      </PageHeader>
      <View />
    </div>
  )
}
