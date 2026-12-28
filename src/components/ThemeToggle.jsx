import { useSyncExternalStore } from 'react'
import { TbSun as Sun, TbMoon as Moon } from 'react-icons/tb'
import { chooseTheme } from '../lib/theme.js'
import { ChristmasSwitch } from './ChristmasControls.jsx'

function subscribe(listener) {
  const observer = new MutationObserver(listener)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })
  return () => observer.disconnect()
}

const snapshot = () => document.documentElement.dataset.theme || 'light'

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, snapshot, () => 'light')
  return (
    <div className="themeControl" role="group" aria-label="Appearance">
      <span className="themeControlLabel">Appearance</span>
      <div className="themeControlOptions">
        {[
          { value: 'light', label: 'Light', icon: Sun },
          { value: 'dark', label: 'Dark', icon: Moon },
        ].map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            className="themeControlOption"
            aria-pressed={theme === value}
            onClick={() => chooseTheme(value)}
          >
            <Icon size={18} strokeWidth={1.75} aria-hidden />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <ChristmasSwitch />
    </div>
  )
}
