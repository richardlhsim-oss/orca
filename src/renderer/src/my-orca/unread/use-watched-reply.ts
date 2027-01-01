import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useWindowActive } from '@/lib/window-activity/use-window-active'
import { nativeChatDockFade } from '@/components/native-chat/appearance/native-chat-dock-fade'
import { saveStorageSoon } from '../storage/save-storage-soon'
import { markRead, type UnreadMessage } from './read-position'
import { readRecordOf, writeReadRecord } from './read-records'
import {
  createReplyWatcher,
  forgetWatched,
  isWatchedToItsEnd,
  loadWatched,
  saveWatched
} from './watched-reply'

const LOOK_AFTER_MS = 250
const EDGE_TOLERANCE_PX = 8
const THIS_RUN = Date.now()

/** Looks once in a moment, and again for as long as `look` asks for it. */
function lookSoon(timer: React.RefObject<number>, look: () => boolean): void {
  if (timer.current !== 0) {
    return
  }
  timer.current = window.setTimeout(() => {
    timer.current = 0
    if (look()) {
      lookSoon(timer, look)
    }
  }, LOOK_AFTER_MS)
}

/** Closing the app cuts a reply off, and the next start would count what the owner already watched as
 *  unread. Only for that: a reply that ends while the app runs follows the usual rules. */
export function useWatchedReply({
  chatKey,
  isShowing,
  running,
  unread,
  scrollRef,
  rowOf,
  sizeOf
}: {
  chatKey: string | null
  isShowing: boolean
  /** The reply being written, or null. */
  running: string | null
  unread: readonly UnreadMessage[]
  scrollRef: React.RefObject<HTMLElement | null>
  rowOf: (key: string) => HTMLElement | null
  /** How many characters a message has; null when it is not loaded. */
  sizeOf: (key: string) => number | null
}): void {
  const shownChat = isShowing ? chatKey : null
  const reading = useWindowActive(shownChat !== null) && shownChat !== null
  const [watch] = useState(() => createReplyWatcher(THIS_RUN))

  const settleEarlierRun = useEffectEvent(() => {
    const watched = shownChat === null ? null : loadWatched(shownChat)
    const size = watched && sizeOf(watched.key)
    if (shownChat === null || !watched || size === null || watched.key === running) {
      return
    }
    const record = readRecordOf(shownChat)
    const isCounted = unread.some(({ key }) => key === watched.key)
    const isEarlierRun = watched.run !== THIS_RUN
    if (record && isCounted && isEarlierRun && isWatchedToItsEnd(watched, watched.key, size)) {
      writeReadRecord(shownChat, markRead(record, new Set([watched.key])))
    }
    if (isCounted || watched.run === THIS_RUN) {
      forgetWatched(shownChat)
    }
  })
  useEffect(() => settleEarlierRun(), [shownChat, running, unread])

  const size = reading && running !== null ? sizeOf(running) : null
  const timer = useRef(0)
  /** True until all of it has been on screen long enough; then only new text or a scroll looks again. */
  const look = useEffectEvent((): boolean => {
    const scroller = scrollRef.current
    if (shownChat === null || running === null || size === null || !scroller) {
      return false
    }
    const view = scroller.getBoundingClientRect()
    const row = rowOf(running)?.getBoundingClientRect()
    const low = view.bottom - nativeChatDockFade(scroller) + EDGE_TOLERANCE_PX
    const isEndOnScreen = !!row && row.height > 0 && row.bottom > view.top && row.bottom <= low
    const watched = watch(running, size, isEndOnScreen, performance.now())
    if (watched && saveWatched(shownChat, watched)) {
      saveStorageSoon()
    }
    return isEndOnScreen && (!watched || watched.recent > 0)
  })
  useEffect(() => {
    if (size !== null) {
      lookSoon(timer, () => look())
    }
  }, [size])

  useEffect(() => {
    const scroller = scrollRef.current
    if (!reading || running === null || !scroller) {
      return
    }
    const onScroll = (): void => lookSoon(timer, () => look())
    const onLeave = (): void => void look()
    scroller.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', onLeave)
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', onLeave)
      window.clearTimeout(timer.current)
      timer.current = 0
      watch('', 0, false, performance.now())
    }
  }, [reading, running, scrollRef, watch])
}
