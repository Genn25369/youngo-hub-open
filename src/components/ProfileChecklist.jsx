import { useEffect, useState } from 'react'
import {
  TbCheckbox as Checkbox,
  TbChevronRight as ChevronRight,
} from 'react-icons/tb'
import { useApi } from '../lib/api.js'
import { A, Section } from './ui.jsx'
import { isPWA } from '../lib/pwa.js'

// Profile checklist: the "Get set up" steps, onboarding and membership renewal
// that used to sit on Action points. Same content, moved to the Profile.

function usePhoneInstall() {
  const [state, setState] = useState({ phone: false, installed: false })
  useEffect(() => {
    const phone = window.matchMedia(
      '(max-width: 900px) and (pointer: coarse)',
    ).matches
    setState({ phone, installed: isPWA() })
  }, [])
  return state
}

function ChecklistRow({ href, title, detail, done }) {
  return (
    <li>
      <A className="setupItem" href={href}>
        {done ? (
          <span className="setupBox setupBoxDone" aria-hidden>
            ✓
          </span>
        ) : (
          <Checkbox
            size={24}
            strokeWidth={1.6}
            aria-hidden
            className="setupBox"
          />
        )}
        <span className="setupCopy">
          <span className="setupTitle">{title}</span>
          {detail && <span className="setupDetail">{detail}</span>}
        </span>
        <ChevronRight size={20} strokeWidth={1.75} aria-hidden />
      </A>
    </li>
  )
}

export function ProfileChecklist() {
  const query = useApi('/member/action-points')
  const { phone, installed } = usePhoneInstall()
  const data = query.data
  if (!data) return null

  const setup = (data.setup?.items || [])
    .filter(
      (item) =>
        !item.clientOnly || (item.clientOnly === 'phone-standalone' && phone),
    )
    .map((item) =>
      item.clientOnly === 'phone-standalone'
        ? { ...item, done: installed }
        : item,
    )
  const onboarding = (data.onboarding || []).map((item) => ({
    ...item,
    done: false,
  }))
  const renewal = (data.renewal || []).map((item) => ({
    ...item,
    done: false,
  }))
  const items = [...onboarding, ...renewal, ...setup]
  if (!items.length) return null
  const done = items.filter((i) => i.done).length
  const pct = Math.round((done / items.length) * 100)
  // Still to do first, finished steps after, so the next step is on top.
  const ordered = [
    ...items.filter((i) => !i.done),
    ...items.filter((i) => i.done),
  ]

  return (
    <Section
      label="Your checklist"
      meta={done + ' of ' + items.length + ' done'}
    >
      <div className="setupCard profileChecklist">
        <div
          className="setupProgress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={items.length}
          aria-valuenow={done}
          aria-label="Checklist progress"
        >
          <span style={{ width: pct + '%' }} />
        </div>
        <p className="setupCount">
          <strong>
            {done} of {items.length} done
          </strong>
          <span> · {items.length - done} to go</span>
        </p>
        <ul className="setupList">
          {ordered.map((item) => (
            <ChecklistRow
              key={item.id}
              href={item.href}
              title={item.title}
              detail={item.detail}
              done={item.done}
            />
          ))}
        </ul>
      </div>
    </Section>
  )
}
