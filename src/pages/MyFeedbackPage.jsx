import { PageHeader } from '../components/ui.jsx'
import { MyFeedback } from '../components/MyFeedback.jsx'
import { TbMessageCircle as MessageCircle } from 'react-icons/tb'

export function MyFeedbackPage() {
  return (
    <div>
      <PageHeader
        icon={MessageCircle}
        title="Your feedback"
        description="Follow your suggestions, answer the team's questions and see what changed."
      />
      <MyFeedback label="Your tickets" />
    </div>
  )
}
