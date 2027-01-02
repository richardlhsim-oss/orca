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
import { createReadingOnScreen } from './reading-on-screen'

/** Row edges round to fractions. */
const EDGE_TOLERANCE_PX = 8
const MAX_CATCH_UP_PAGES = 100
/** Nothing tells when a page that lay over the chat has gone. */
const COVERED_AGAIN_MS = 1000
const NOTHING: readonly UnreadMessage[] = []

/** Where a message's text ends: its line of time and buttons may already stand in the fade. */
function endOf(row: HTMLElement): number {
  const { bottom } = row.getBoundingClientRect()
  const controls = [...row.querySelectorAll('[data-native-chat-reply-actions]')].at(-1)
  const line = controls?.getBoundingClientRect()
  if (!line?.height || line.bottom < bottom - EDGE_TOLERANCE_PX) {
    return bottom
  }
  const text = controls?.previousElementSibling?.getBoundingClientRect()
  return text?.height ? Math.min(text.bottom, line.top) : line.top
}

/** Another page or a dialog lies over the message's end; a floating button hides only a part of it. */
function isCovered(scroller: HTMLElement, { left, right }: DOMRect, end: number): boolean {
  return [left + 8, (left + right) / 2, right - 8].every((x) => {
    const top = document.elementFromPoint(x, end - EDGE_TOLERANCE_PX - 1)
    return top !== null && !scroller.contains(top)
  })
}

export type ChatUnread = {
  /** Oldest first. */
  unread: readonly UnreadMessage[]
  /** Older messages are still being read, so there may be more. */
  isCounting: boolean
  /** Takes the oldest unread message off the list, for the view to go to. */
  takeNext: () => UnreadMessage | null
  putBack: (message: UnreadMessage) => void
  /** The owner scrolled, or asked for the newest message. */
  ownerMoved: () => void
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
  const [reader] = useState(() => createReadingOnScreen())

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
    const readAhead = chat.running?.filter((key) => !record?.seen.includes(key)) ?? []
    if (unread.length + readAhead.length === 0) {
      return null
    }
    const view = scroller.getBoundingClientRect()
    // Half way into the fade, the last line of a text can still be read.
    const bottom = view.bottom - nativeChatDockFade(scroller) / 2 + 1
    const onScreen = new Set<string>()
    let hasCovered = false
    for (const key of [...unread.map((message) => message.key), ...readAhead]) {
      const row = rowOf(key)
      const box = row?.getBoundingClientRect()
      const end = row ? endOf(row) : 0
      if (box && box.height > 0 && end > view.top && end <= bottom) {
        if (isCovered(scroller, box, end)) {
          hasCovered = true
        } else {
          onScreen.add(key)
        }
      }
    }
    const { read, waitMs } = reader.look(onScreen)
    const known = readRecordOf(chatKey)
    if (known) {
      writeReadRecord(chatKey, markRead(known, read))
    }
    return waitMs ?? (hasCovered ? COVERED_AGAIN_MS : null)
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
    // A turn that folds its steps away can bring a reply's end on screen without a scroll.
    for (const box of [scroller, ...scroller.children]) {
      resized.observe(box)
    }
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      scroller.removeEventListener('scroll', again)
      resized.disconnect()
      lookAgain.current = () => {}
      reader.pause()
    }
  }, [reader, reading, scrollRef])
  useEffect(() => lookAgain.current(), [unread, chat.running])
  useEffect(() => (enabled ? reader.ownerMoved : undefined), [enabled, reader])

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
    const [next, ...others] = known ? unreadMessages(chat, known) : NOTHING
    if (chatKey === null || !known || !next) {
      return null
    }
    reader.hold(others.map(({ key }) => key))
    writeReadRecord(chatKey, markRead(known, new Set([next.key])))
    return next
  }, [chat, chatKey, reader])
  const putBack = useCallback(
    (message: UnreadMessage) => {
      const known = chatKey === null ? null : readRecordOf(chatKey)
      if (chatKey !== null && known) {
        writeReadRecord(chatKey, markUnread(known, message))
      }
    },
    [chatKey]
  )
  const ownerMoved = useCallback(() => {
    reader.ownerMoved()
    lookAgain.current()
  }, [reader])
  return {
    unread,
    isCounting,
    takeNext,
    putBack,
    ownerMoved
  }
}
