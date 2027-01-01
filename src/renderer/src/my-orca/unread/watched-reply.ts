const PREFIX = 'my-orca.watched:'
/** How long the end must have been on screen, as for any other message. */
export const WATCHED_AFTER_MS = 1000

/** How far the owner has watched a reply that is still being written. */
export type WatchedReply = {
  key: string
  /** Its characters so far. */
  size: number
  /** How many of them came in the last second: about what a killed app had drawn but not yet saved. */
  recent: number
  /** The app run that saw it. */
  run: number
}

/** The reply was cut short with nothing new since it was watched. */
export function isWatchedToItsEnd(watched: WatchedReply, key: string, size: number): boolean {
  return watched.key === key && size <= watched.size + watched.recent
}

/** Follows one reply as it grows; gives what was watched once its end stayed on screen long enough.
 *  Following trails new lines, so an end that is gone for less than that has not been left. */
export function createReplyWatcher(
  run: number
): (key: string, size: number, isEndOnScreen: boolean, now: number) => WatchedReply | null {
  let watching: { key: string; since: number; goneAt: number | null } | null = null
  let sizes: { at: number; size: number }[] = []
  return (key, size, isEndOnScreen, now) => {
    const hasLeft = !!watching?.goneAt && now - watching.goneAt >= WATCHED_AFTER_MS
    if (watching?.key !== key || hasLeft) {
      watching = null
      sizes = []
    }
    sizes.push({ at: now, size })
    while (sizes.length > 1 && now - sizes[1]!.at >= WATCHED_AFTER_MS) {
      sizes.shift()
    }
    if (!isEndOnScreen) {
      if (watching) {
        watching.goneAt ??= now
      }
      return null
    }
    watching = { key, since: watching?.since ?? now, goneAt: null }
    return now - watching.since < WATCHED_AFTER_MS
      ? null
      : { key, size, recent: Math.max(0, size - sizes[0]!.size), run }
  }
}

export function loadWatched(chatKey: string): WatchedReply | null {
  try {
    const value = JSON.parse(localStorage.getItem(PREFIX + chatKey) ?? 'null')
    return typeof value?.key === 'string' &&
      [value.size, value.recent, value.run].every((part) => typeof part === 'number')
      ? value
      : null
  } catch {
    return null
  }
}

/** False when nothing was written. */
export function saveWatched(chatKey: string, watched: WatchedReply): boolean {
  try {
    const next = JSON.stringify(watched)
    if (localStorage.getItem(PREFIX + chatKey) === next) {
      return false
    }
    localStorage.setItem(PREFIX + chatKey, next)
    return true
  } catch {
    return false
  }
}

export function forgetWatched(chatKey: string): void {
  localStorage.removeItem(PREFIX + chatKey)
}
