import { lazy, Suspense } from 'react'

// The effects download only in season, for members who keep them on. They are
// decoration, so a failed download shows nothing instead of breaking the page.
const effect = (name) => {
  const Effect = lazy(() =>
    import('../features/christmas/Christmas.jsx')
      .then((module) => ({ default: module[name] }))
      .catch(() => ({ default: () => null })),
  )
  return function ChristmasEffect(props) {
    return (
      <Suspense fallback={null}>
        <Effect {...props} />
      </Suspense>
    )
  }
}

export const ChristmasSnow = effect('Snow')
export const ChristmasLights = effect('Lights')
export const Sleigh = effect('SleighRide')
export const TwelveGifts = effect('TwelveGifts')
export const SnowyLobster = effect('SnowyLobster')
