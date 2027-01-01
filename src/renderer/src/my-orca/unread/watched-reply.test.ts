import { expect, it } from 'vitest'
import { createReplyWatcher, isWatchedToItsEnd, type WatchedReply } from './watched-reply'

/** 10 characters every 100 ms, with its end on screen between two moments. */
function watchUntil(end: number, shown: (now: number) => boolean): WatchedReply | null {
  const watch = createReplyWatcher(1)
  let watched: WatchedReply | null = null
  for (let now = 0; now <= end; now += 250) {
    watched = watch('reply', now / 10, shown(now), now) ?? watched
  }
  return watched
}

it('knows a cut-off reply that was watched to its end', () => {
  const watched = watchUntil(5000, () => true)!
  expect(isWatchedToItsEnd(watched, 'reply', 500)).toBe(true)
  // Drawn in the moment before a kill, after the last save.
  expect(isWatchedToItsEnd(watched, 'reply', 550)).toBe(true)
})

it('leaves text that came after watching unread', () => {
  expect(
    isWatchedToItsEnd(
      watchUntil(5000, () => true)!,
      'reply',
      700
    )
  ).toBe(false)
  const scrolledAway = watchUntil(9000, (now) => now <= 3000)!
  expect(isWatchedToItsEnd(scrolledAway, 'reply', 900)).toBe(false)
  expect(isWatchedToItsEnd(scrolledAway, 'another', 300)).toBe(false)
})

it('does not take a glance for reading', () => {
  expect(watchUntil(5000, (now) => now % 2500 < 750)).toBeNull()
})

it('keeps watching while the view catches up with new lines', () => {
  const watched = watchUntil(5000, (now) => now % 1000 < 750)!
  expect(isWatchedToItsEnd(watched, 'reply', 500)).toBe(true)
})
