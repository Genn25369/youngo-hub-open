import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import {
  CHRISTMAS_STORAGE_KEY,
  chooseChristmas,
  christmasAvailable,
  christmasCountdown,
  christmasPreference,
  christmasState,
  endFlurry,
  flurryWaiting,
  giftOpensOn,
  newYearGreeting,
  snowsOn,
  twelveGifts,
} from '../src/lib/season.js'
import { GIFTS } from '../src/features/christmas/gifts.js'
import {
  flakeCount,
  makeFlake,
  moveFlake,
} from '../src/features/christmas/snow.js'

const root = new URL('../', import.meta.url)
const read = (path) => readFile(new URL(path, root), 'utf8')
const day = (month, date) => new Date(2026, month - 1, date, 12)

function memoryStorage() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
}

test('Christmas is offered from 1 December to 6 January only', () => {
  assert.equal(christmasAvailable(day(11, 30)), false)
  assert.equal(christmasAvailable(day(12, 1)), true)
  assert.equal(christmasAvailable(day(12, 31)), true)
  assert.equal(christmasAvailable(day(1, 6)), true)
  assert.equal(christmasAvailable(day(1, 7)), false)
})

test('Christmas is on by default, and a member who turns it off keeps it off', () => {
  const storage = memoryStorage()
  const now = day(12, 22)
  assert.equal(christmasState({ now, storage }), 'on')
  assert.equal(storage.getItem(CHRISTMAS_STORAGE_KEY), null)
  chooseChristmas(false, { storage })
  assert.equal(storage.getItem(CHRISTMAS_STORAGE_KEY), 'off')
  assert.equal(
    christmasState({ now, storage }),
    'off',
    'the default must not override the choice',
  )
  chooseChristmas(true, { storage })
  assert.equal(
    christmasState({ now: day(1, 7), storage }),
    'unavailable',
    'a saved choice must not outlive the season',
  )
})

test('the switch still works when browser storage is blocked', () => {
  const storage = {
    getItem() {
      throw new Error('blocked')
    },
    setItem() {
      throw new Error('blocked')
    },
  }
  const now = day(12, 22)
  chooseChristmas(true, { storage })
  assert.equal(christmasState({ now, storage }), 'on')
  chooseChristmas(false, { storage })
  assert.equal(christmasState({ now, storage }), 'off')
  // A later saved answer replaces the one held in memory.
  chooseChristmas(false, { storage: memoryStorage() })
  assert.equal(christmasPreference(memoryStorage()), null)
})

test('switching on asks for one flurry and switching off cancels it', () => {
  const storage = memoryStorage()
  chooseChristmas(true, { storage, now: 1000 })
  assert.equal(flurryWaiting(1000), true)
  assert.equal(flurryWaiting(60_000), false)
  endFlurry()
  assert.equal(flurryWaiting(1000), false, 'it must not replay')
  chooseChristmas(true, { storage, now: 1000 })
  chooseChristmas(false, { storage, now: 1000 })
  assert.equal(flurryWaiting(1000), false)
})

test('the countdown reads naturally through the season', () => {
  const expected = [
    [day(12, 1), '24 days to Christmas'],
    [day(12, 23), '2 days to Christmas'],
    [day(12, 24), 'Christmas Eve'],
    [day(12, 25), 'Merry Christmas'],
    [day(12, 26), '6 days to New Year'],
    [day(12, 30), '2 days to New Year'],
    [day(12, 31), 'New Year’s Eve'],
    [day(1, 1), 'Happy New Year'],
    [day(1, 7), null],
  ]
  for (const [now, text] of expected)
    assert.equal(christmasCountdown(now), text)
})

test('one gift opens each day from Christmas Day to 5 January', () => {
  const ready = (month, date, year = 2026) =>
    twelveGifts(new Date(year, month - 1, date, 0, 0, 1))
  assert.equal(ready(12, 19), null, 'no locked gifts for weeks beforehand')
  assert.deepEqual(ready(12, 20), { year: 2026, ready: 0 })
  assert.deepEqual(ready(12, 24), { year: 2026, ready: 0 })
  assert.deepEqual(ready(12, 25), { year: 2026, ready: 1 })
  assert.deepEqual(ready(12, 31), { year: 2026, ready: 7 })
  // January still belongs to the Christmas before it.
  assert.deepEqual(ready(1, 1, 2027), { year: 2026, ready: 8 })
  assert.deepEqual(ready(1, 6, 2027), { year: 2026, ready: 12 })
  assert.equal(ready(1, 7, 2027), null)
  assert.equal(giftOpensOn(12, 2026).toDateString(), 'Tue Jan 05 2027')
})

test('there are twelve gifts, each leads to a real page and stays true every year', async () => {
  assert.equal(GIFTS.length, 12)
  assert.equal(new Set(GIFTS.map((gift) => gift.href)).size, 12)
  const app = await read('src/App.jsx')
  const routes = [...app.matchAll(/^ {2}\[\/(\^.*)\/, \w+\],$/gm)].map(
    (match) => new RegExp(match[1]),
  )
  assert.ok(routes.length > 40, 'the route table was read')
  for (const { href, title, body, action } of GIFTS) {
    assert.ok(
      routes.some((route) => route.test(href)),
      href,
    )
    assert.doesNotMatch(`${title} ${body} ${action}`, /\b20\d\d\b|COP\d|SB\d/)
  }
})

test('the sleigh tows a New Year greeting from 31 December', () => {
  assert.equal(newYearGreeting(day(12, 30)), null)
  assert.equal(newYearGreeting(day(12, 31)), 'Happy 2027')
  assert.equal(newYearGreeting(new Date(2027, 0, 1)), 'Happy 2027')
  assert.equal(newYearGreeting(new Date(2027, 0, 7)), null)
})

test('snow falls on browsing pages and stays off working pages', () => {
  for (const path of ['/', '/calendar', '/groups/finance', '/coys'])
    assert.equal(snowsOn(path), true, path)
  for (const path of [
    '/admin',
    '/mail',
    '/onboarding/course',
    '/staff/review',
    '/resources/issues',
    '/submissions/new',
    '/profile',
    '/negotiations',
    '/a-page-added-later',
  ])
    assert.equal(snowsOn(path), false, path)
})

test('snow stays light on phones and never leaves the screen for good', () => {
  assert.ok(flakeCount(390, 844) < flakeCount(1440, 900))
  assert.ok(flakeCount(3840, 2160) <= 80)
  const flake = makeFlake(400, 800)
  for (let i = 0; i < 5000; i += 1) moveFlake(flake, 0.05, 400, 800)
  assert.ok(flake.x > -20 && flake.x < 420)
  assert.ok(flake.y > -20 && flake.y < 820)
})

test('only the Christmas stylesheet may loop an animation, and it uses tokens', async () => {
  const styles = (await readdir(new URL('src/', root), { recursive: true }))
    .map((file) => `src/${file.replaceAll('\\', '/')}`)
    .filter((file) => file.endsWith('.css'))
  const looping = []
  for (const file of styles) {
    if (/animation[^;]*\binfinite\b/i.test(await read(file))) looping.push(file)
  }
  assert.deepEqual(looping, ['src/features/christmas/christmas.css'])
  assert.doesNotMatch(
    await read('src/features/christmas/christmas.css'),
    /#[\da-f]{3,8}\b|rgba?\(/i,
  )
})

test('the Christmas logo is transparent and never replaces the YOUNGO logo', async () => {
  const { data, info } = await sharp(
    fileURLToPath(new URL('public/brand/youngo-hub-logo-christmas.png', root)),
  )
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const alpha = (x, y) => data[(y * info.width + x) * 4 + 3]
  assert.equal(alpha(0, 0), 0, 'background')
  assert.equal(alpha(378, 247), 0, 'inside the first O')
  assert.equal(alpha(150, 150), 255, 'white hat trim')
  const [brand, shell] = await Promise.all([
    read('src/components/Brand.jsx'),
    read('src/components/Shell.jsx'),
  ])
  assert.match(brand, /festive = christmas && !constituencyOnly/)
  assert.equal(shell.match(/<Brand christmas=\{christmas\} \/>/g)?.length, 2)
})

test('the effects load on demand', async () => {
  for (const file of ['src/components/Shell.jsx', 'src/pages/Home.jsx'])
    assert.doesNotMatch(await read(file), /features\/christmas/, file)
  assert.match(
    await read('src/components/ChristmasLayer.jsx'),
    /import\('\.\.\/features\/christmas\/Christmas\.jsx'\)/,
  )
})

test('Christmas colours keep text readable in Light and Dark', async () => {
  const css = await read('src/styles/tokens.css')
  const tokens = (pattern) =>
    Object.fromEntries(
      [...css.match(pattern)[1].matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(
        (match) => [match[1], match[2]],
      ),
    )
  const luminance = (hex) => {
    const [r, g, b] = hex.match(/[\da-f]{2}/gi).map((value) => {
      const channel = parseInt(value, 16) / 255
      return channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4
    })
    return r * 0.2126 + g * 0.7152 + b * 0.0722
  }
  const contrast = (a, b) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (light + 0.05) / (dark + 0.05)
  }
  const base = tokens(/:root\s*{([^}]+)}/)
  const themes = {
    light: {
      ...base,
      ...tokens(/\n\.shell\[data-season='christmas'\]\s*{([^}]+)}/),
    },
    dark: {
      ...base,
      ...tokens(/\n\[data-theme='dark'\]\s*{([^}]+)}/),
      ...tokens(
        /\[data-theme='dark'\] \.shell\[data-season='christmas'\]\s*{([^}]+)}/,
      ),
    },
  }
  for (const [name, theme] of Object.entries(themes)) {
    for (const surface of ['canvas', 'surface', 'raised', 'nav-surface']) {
      for (const text of ['text-1', 'text-2', 'text-3', 'accent']) {
        const ratio = contrast(theme[text], theme[`hub-${surface}`])
        assert.ok(ratio >= 4.5, `${name}: ${text} on ${surface} = ${ratio}`)
      }
    }
    const pennant = contrast(
      theme['christmas-pennant-ink'],
      theme['christmas-berry'],
    )
    assert.ok(pennant >= 4.5, `${name}: New Year greeting = ${pennant}`)
    // Snow passes behind headings, so the main text must survive a flake too.
    for (const text of ['text-1', 'text-2']) {
      const ratio = contrast(theme[text], theme['christmas-flake'])
      assert.ok(ratio >= 3, `${name}: ${text} on a snowflake = ${ratio}`)
    }
  }
})
