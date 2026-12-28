import { TbBell as Bell } from 'react-icons/tb'
import { A, PageHeader } from '../components/ui.jsx'
import { NotificationComposer } from '../components/NotificationComposer.jsx'
import { NotificationList } from '../components/NotificationList.jsx'

export function Notifications() {
  return (
    <div className="stack notifPage">
      <PageHeader
        icon={Bell}
        title="Notifications"
        description="News, deadlines and action points for you."
        action={<NotificationComposer />}
      >
        <A href="/profile#alerts" className="inlineLink">
          Device alerts
        </A>
        <A href="/profile#email-updates" className="inlineLink">
          Email preferences and weekly digest
        </A>
      </PageHeader>
      <NotificationList />
    </div>
  )
}
