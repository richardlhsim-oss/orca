/** How long a message's end must stay on screen. */
export const READ_AFTER_MS = 1000

export type ReadingOnScreen = {
  /** One click of the unread button reads one message: the others wait for the owner. */
  hold: (keys: readonly string[]) => void
  ownerMoved: () => void
  /** Nobody is looking: what is on screen now has to stay there again. */
  pause: () => void
  look: (onScreen: ReadonlySet<string>) => { read: ReadonlySet<string>; waitMs: number | null }
}

/** A message is read once its end stayed on screen, whoever brought it there. */
export function createReadingOnScreen(
  now: () => number = () => performance.now()
): ReadingOnScreen {
  const shownSince = new Map<string, number>()
  let held: ReadonlySet<string> = new Set()
  return {
    hold: (keys) => {
      held = new Set(keys)
      shownSince.clear()
    },
    ownerMoved: () => {
      held = new Set()
    },
    pause: () => shownSince.clear(),
    look: (onScreen) => {
      for (const key of shownSince.keys()) {
        if (!onScreen.has(key)) {
          shownSince.delete(key)
        }
      }
      const read = new Set<string>()
      let waitMs: number | null = null
      for (const key of onScreen) {
        if (held.has(key)) {
          continue
        }
        const since = shownSince.get(key) ?? now()
        shownSince.set(key, since)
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
