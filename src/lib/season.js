import { useSyncExternalStore } from 'react'

// Christmas is on for members by default. Only a member's own choice is saved.
export const CHRISTMAS_STORAGE_KEY = 'youngo-hub:christmas'
// Long enough for the effects to download on a slow connection.
const FLURRY_WAIT_MS = 8000

const CHOICES = new Set(['on', 'off'])
const listeners = new Set()
let unsavedChoice = null
let flurryWaitsUntil = 0

function browserStorage() {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

// The season runs from 1 December to 6 January on the member's own calendar.
export function christmasAvailable(now = new Date()) {
  const month = now.getMonth()
  return month === 11 || (month === 0 && now.getDate() <= 6)
}

export function christmasPreference(storage = browserStorage()) {
  try {
    const saved = storage?.getItem(CHRISTMAS_STORAGE_KEY)
    return CHOICES.has(saved) ? saved : unsavedChoice
  } catch {
    return unsavedChoice
  }
}

/** 'unavailable' out of season, otherwise 'on' unless switched off. */
export function christmasState({
  now = new Date(),
  storage = browserStorage(),
} = {}) {
  if (!christmasAvailable(now)) return 'unavailable'
  return christmasPreference(storage) || 'on'
}

export function chooseChristmas(
  on,
  { storage = browserStorage(), now = Date.now() } = {},
) {
  const choice = on ? 'on' : 'off'
  unsavedChoice = null
  try {
    if (!storage) throw new Error('No storage')
    storage.setItem(CHRISTMAS_STORAGE_KEY, choice)
  } catch {
    // The switch still works for this page when storage is unavailable.
    unsavedChoice = choice
  }
  flurryWaitsUntil = on ? now + FLURRY_WAIT_MS : 0
  listeners.forEach((listener) => listener())
}

/** True just after a member switches Christmas on, until endFlurry runs. */
export function flurryWaiting(now = Date.now()) {
  return now < flurryWaitsUntil
}

export function endFlurry() {
  flurryWaitsUntil = 0
}

function subscribe(listener) {
  const storageChanged = (event) => {
    if (event.key === CHRISTMAS_STORAGE_KEY || event.key === null) listener()
  }
  listeners.add(listener)
  window.addEventListener('storage', storageChanged)
  // Ends the season in a tab that was left open past the last day.
  document.addEventListener('visibilitychange', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', storageChanged)
    document.removeEventListener('visibilitychange', listener)
  }
}

export function useChristmas() {
  return useSyncExternalStore(
    subscribe,
    () => christmasState(),
    () => 'unavailable',
  )
}

const plural = (n) => `${n} ${n === 1 ? 'day' : 'days'}`

export function christmasCountdown(now = new Date()) {
  if (!christmasAvailable(now)) return null
  if (now.getMonth() === 0) return 'Happy New Year'
  const day = now.getDate()
  if (day < 24) return `${plural(25 - day)} to Christmas`
  if (day === 24) return 'Christmas Eve'
  if (day === 25) return 'Merry Christmas'
  if (day < 31) return `${plural(32 - day)} to New Year`
  return 'New Year’s Eve'
}

/** The greeting the sleigh tows from New Year's Eve until the season ends. */
export function newYearGreeting(now = new Date()) {
  if (!christmasAvailable(now)) return null
  if (now.getMonth() === 0) return `Happy ${now.getFullYear()}`
  return now.getDate() === 31 ? `Happy ${now.getFullYear() + 1}` : null
}

const GIFT_COUNT = 12

/** The day a gift opens: gift 1 on 25 December, gift 12 on 5 January. */
export function giftOpensOn(gift, year) {
  return new Date(year, 11, 24 + gift)
}

/** The twelve gifts on Home, shown from 20 December. `ready` is how many can
 *  be opened by now, and `year` is the December they belong to. */
export function twelveGifts(now = new Date()) {
  if (!christmasAvailable(now)) return null
  if (now.getMonth() === 11 && now.getDate() < 20) return null
  const year = now.getFullYear() - (now.getMonth() === 0 ? 1 : 0)
  let ready = 0
  while (ready < GIFT_COUNT && giftOpensOn(ready + 1, year) <= now) ready += 1
  return { year, ready }
}

// Snow only falls on browsing pages. Forms, the course, mail, admin and review
// pages are left out by default, including any added later.
const SNOWY =
  /^\/(?:$|(?:calendar|groups|opportunities|coys|directory|library|policy-news|help|search|notifications)(?:\/|$)|resources$)/

export function snowsOn(path) {
  return SNOWY.test(path)
}
