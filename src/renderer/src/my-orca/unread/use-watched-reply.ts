import { useEffect, useEffectEvent, useState } from 'react'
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

const LOOK_EVERY_MS = 250
const EDGE_TOLERANCE_PX = 8
const THIS_RUN = Date.now()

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

  const look = useEffectEvent(() => {
    const scroller = scrollRef.current
    const size = running === null ? null : sizeOf(running)
    if (shownChat === null || running === null || !scroller || size === null) {
      return
    }
    const view = scroller.getBoundingClientRect()
    const row = rowOf(running)?.getBoundingClientRect()
    const low = view.bottom - nativeChatDockFade(scroller) + EDGE_TOLERANCE_PX
    const isEndOnScreen = !!row && row.height > 0 && row.bottom > view.top && row.bottom <= low
    const watched = watch(running, size, isEndOnScreen, performance.now())
    if (watched && saveWatched(shownChat, watched)) {
      saveStorageSoon()
    }
  })
  useEffect(() => {
    if (!reading || running === null) {
      return
    }
    const timer = window.setInterval(() => look(), LOOK_EVERY_MS)
    const onLeave = (): void => look()
    window.addEventListener('pagehide', onLeave)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('pagehide', onLeave)
    }
  }, [reading, running])
}
