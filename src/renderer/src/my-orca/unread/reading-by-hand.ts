/** How long a message's end must stay on screen. */
export const READ_AFTER_MS = 1000
/** Following may nudge the view by a few pixels without it being a new place. */
const SAME_PLACE_PX = 8

export type ReadingByHand = {
  ownerScrolled: () => void
  appScrolled: (distance: number) => void
  away: () => void
  look: (onScreen: ReadonlySet<string>) => { read: ReadonlySet<string>; waitMs: number | null }
}

/** A message is read once the owner scrolled to where its end shows and it stayed there. What the
 *  app itself brings on screen is not read. */
export function createReadingByHand(now: () => number = () => performance.now()): ReadingByHand {
  const shownSince = new Map<string, number>()
  let movedByApp = Number.POSITIVE_INFINITY
  return {
    ownerScrolled: () => {
      movedByApp = 0
    },
    appScrolled: (distance) => {
      movedByApp += distance
      if (distance === Number.POSITIVE_INFINITY) {
        shownSince.clear()
      }
    },
    away: () => {
      movedByApp = Number.POSITIVE_INFINITY
      shownSince.clear()
    },
    look: (onScreen) => {
      for (const key of shownSince.keys()) {
        if (!onScreen.has(key)) {
          shownSince.delete(key)
        }
      }
      if (movedByApp <= SAME_PLACE_PX) {
        for (const key of onScreen) {
          if (!shownSince.has(key)) {
            shownSince.set(key, now())
          }
        }
      }
      const read = new Set<string>()
      let waitMs: number | null = null
      for (const [key, since] of shownSince) {
        const left = since + READ_AFTER_MS - now()
        if (left <= 0) {
          read.add(key)
          shownSince.delete(key)
        } else {
          waitMs = Math.min(waitMs ?? left, left)
        }
      }
      return { read, waitMs }
    }
  }
}
