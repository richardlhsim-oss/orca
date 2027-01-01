import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useWindowActive } from '@/lib/window-activity/use-window-active'
import { nativeChatDockFade } from '@/components/native-chat/appearance/native-chat-dock-fade'
import {
  firstReadRecord,
  hasUnreadGap,
  markRead,
  markReadUpTo,
  markUnread,
  nextJournalRecord,
  settleRecord,
  unreadMessages,
  type LoadedChat,
  type ReadOrder,
  type ReadRecord,
  type UnreadMessage
} from './read-position'
import { loadEarlierJournalRecord } from './read-record-storage'
import { offerReadUpTo, type ClickedRow } from './read-up-to'
import { readRecordOf, useReadRecord, writeReadRecord } from './read-records'
import { createReadingByHand } from './reading-by-hand'

/** Row edges round to fractions. */
const EDGE_TOLERANCE_PX = 8
const MAX_CATCH_UP_PAGES = 100
const NOTHING: readonly UnreadMessage[] = []

export type ChatUnread = {
  /** Oldest first. */
  unread: readonly UnreadMessage[]
  /** Older messages are still being read, so there may be more. */
  isCounting: boolean
  /** Takes the oldest unread message off the list, for the view to go to. */
  takeNext: () => UnreadMessage | null
  putBack: (message: UnreadMessage) => void
  ownerScrolled: () => void
  appScrolled: (distance: number) => void
}

/** What the owner has not read in one chat, kept across tabs and restarts. */
export function useChatUnread({
  chatKey,
  chat,
  isShowing,
  scrollRef,
  rowOf,
  loadOlder,
  placeOf
}: {
  /** Null where nothing is tracked. */
  chatKey: string | null
  chat: LoadedChat
  /** The chat is in front and shows what its host holds now. */
  isShowing: boolean
  scrollRef: React.RefObject<HTMLElement | null>
  /** The drawn element whose end is the message's end; null while it is not drawn or is folded. */
  rowOf: (key: string) => HTMLElement | null
  /** Reads older messages; false when there are none to read now. */
  loadOlder: (isCaughtUp: () => boolean) => Promise<boolean>
  /** Where a row stands, and what the chat shows below it; null for one it does not know. */
  placeOf: (row: ClickedRow) => {
    at: ReadOrder
    isLater: (message: UnreadMessage) => boolean
  } | null
}): ChatUnread {
  const enabled = chatKey !== null && isShowing
  const reading = useWindowActive(enabled) && enabled
  const record = useReadRecord(chatKey)
  const [hand] = useState(() => createReadingByHand())

  useEffect(() => {
    if (chatKey === null || !isShowing || chat.oldest === null) {
      return
    }
    const known = readRecordOf(chatKey)
    // My Orca 1 could start a new chat's record at a clock time, past every message to come.
    const isUsable = known && !(known.through[0] > 1e11 && chat.oldest[0] < 1e11)
    const first = (): ReadRecord => {
      const earlier = known ? null : loadEarlierJournalRecord(chatKey)
      return earlier ? nextJournalRecord(chat, earlier) : firstReadRecord(chat)
    }
    writeReadRecord(chatKey, settleRecord(chat, isUsable ? known : first()))
  }, [chat, chatKey, isShowing])

  const unread = useMemo(() => (record ? unreadMessages(chat, record) : NOTHING), [chat, record])

  const isCounting = enabled && record !== null && hasUnreadGap(chat, record)
  const loadPage = useEffectEvent(loadOlder)
  const counting = useRef(isCounting)
  useEffect(() => {
    counting.current = isCounting
    if (!isCounting) {
      return
    }
    let left = false
    void (async () => {
      for (let page = 0; page < MAX_CATCH_UP_PAGES && !left; page += 1) {
        if (!(await loadPage(() => !counting.current).catch(() => false))) {
          return
        }
      }
    })()
    return () => {
      left = true
    }
  }, [isCounting])

  const look = useEffectEvent((): number | null => {
    const scroller = scrollRef.current
    if (chatKey === null || !reading || !scroller) {
      return null
    }
    const view = scroller.getBoundingClientRect()
    const bottom = view.bottom - nativeChatDockFade(scroller) + EDGE_TOLERANCE_PX
    const onScreen = new Set<string>()
    const readAhead = chat.running?.filter((key) => !record?.seen.includes(key)) ?? []
    for (const key of [...unread.map((message) => message.key), ...readAhead]) {
      const row = rowOf(key)?.getBoundingClientRect()
      if (row && row.height > 0 && row.bottom > view.top && row.bottom <= bottom) {
        onScreen.add(key)
      }
    }
    const { read, waitMs } = hand.look(onScreen)
    const known = readRecordOf(chatKey)
    if (known) {
      writeReadRecord(chatKey, markRead(known, read))
    }
    return waitMs
  })
  const lookAgain = useRef(() => {})
  useEffect(() => {
    const scroller = scrollRef.current
    if (!reading || !scroller) {
      return
    }
    let frame = 0
    let timer = 0
    const again = (): void => {
      if (frame === 0) {
        frame = requestAnimationFrame(() => {
          frame = 0
          window.clearTimeout(timer)
          const waitMs = look()
          if (waitMs !== null) {
            timer = window.setTimeout(again, waitMs)
          }
        })
      }
    }
    lookAgain.current = again
    again()
    scroller.addEventListener('scroll', again, { passive: true })
    const resized = new ResizeObserver(again)
    resized.observe(scroller)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      scroller.removeEventListener('scroll', again)
      resized.disconnect()
      lookAgain.current = () => {}
    }
  }, [reading, scrollRef])
  useEffect(() => lookAgain.current(), [unread, chat.running])
  // Coming back to a chat puts it on screen; the owner did not scroll there.
  useEffect(() => (enabled ? hand.away : undefined), [enabled, hand])

  const readUpTo = useEffectEvent((row: ClickedRow): (() => void) | null | undefined => {
    const place = placeOf(row)
    if (!place) {
      return undefined
    }
    return unread.every(place.isLater)
      ? null
      : () => {
          const known = chatKey === null ? null : readRecordOf(chatKey)
          if (chatKey !== null && known) {
            writeReadRecord(chatKey, markReadUpTo(chat, known, place))
          }
        }
  })
  useEffect(() => {
    const scroller = scrollRef.current
    return enabled && scroller ? offerReadUpTo(scroller, (row) => readUpTo(row)) : undefined
  }, [enabled, scrollRef])

  const takeNext = useCallback((): UnreadMessage | null => {
    const known = chatKey === null ? null : readRecordOf(chatKey)
    const next = known ? unreadMessages(chat, known)[0] : undefined
    if (chatKey === null || !known || !next) {
      return null
    }
    hand.appScrolled(Number.POSITIVE_INFINITY)
    writeReadRecord(chatKey, markRead(known, new Set([next.key])))
    return next
  }, [chat, chatKey, hand])
  const putBack = useCallback(
    (message: UnreadMessage) => {
      const known = chatKey === null ? null : readRecordOf(chatKey)
      if (chatKey !== null && known) {
        writeReadRecord(chatKey, markUnread(known, message))
      }
    },
    [chatKey]
  )
  const ownerScrolled = useCallback(() => {
    hand.ownerScrolled()
    lookAgain.current()
  }, [hand])
  return {
    unread,
    isCounting,
    takeNext,
    putBack,
    ownerScrolled,
    appScrolled: hand.appScrolled
  }
}
