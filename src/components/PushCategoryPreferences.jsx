import { useState } from 'react'
import { apiPatch, useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'

export const PUSH_CATEGORIES = [
  {
    key: 'action_point',
    label: 'Action points',
    description: 'Tasks and meeting actions assigned to you, and role updates.',
  },
  {
    key: 'deadline',
    label: 'Deadlines',
    description:
      'Submissions, decisions and selections that are about to close.',
  },
  {
    key: 'announcement',
    label: 'Hub announcements',
    description: 'News the Hub team sends to the whole constituency.',
  },
  {
    key: 'group_mail',
    label: 'Working-group news',
    description: 'Announcements from groups you have joined.',
  },
  {
    key: 'policy_news',
    label: 'Policy news',
    description: 'New EU, UNFCCC and G20 updates. Off unless you want them.',
  },
]

/**
 * Which kinds of notification may reach this account's devices. The choice is
 * per account; the on/off switch above it is per device. Each toggle saves
 * straight away so there is no separate save step to forget.
 */
export function PushCategoryPreferences() {
  const { account } = useAccount()
  const query = useApi('/member/notifications/preferences', [account?.id])
  const [override, setOverride] = useState({})
  const [error, setError] = useState('')
  const push = { ...(query.data?.push || {}), ...override }
  if (!query.data) return null

  const toggle = async (key, enabled) => {
    setOverride((current) => ({ ...current, [key]: enabled }))
    setError('')
    try {
      await apiPatch('/member/notifications/preferences', {
        push: { [key]: enabled },
      })
    } catch (thrown) {
      setOverride((current) => ({ ...current, [key]: !enabled }))
      setError(thrown.message)
    }
  }

  return (
    <fieldset className="stackSm pushCategories">
      <legend className="meta">Send to my devices</legend>
      {PUSH_CATEGORIES.map((category) => (
        <label className="authCheck" key={category.key}>
          <input
            type="checkbox"
            checked={Boolean(push[category.key])}
            onChange={(event) => toggle(category.key, event.target.checked)}
          />
          <span>
            <strong>{category.label}</strong>
            <small>{category.description}</small>
          </span>
        </label>
      ))}
      {error && (
        <p className="notificationNotice notificationNoticeWarn" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  )
}
