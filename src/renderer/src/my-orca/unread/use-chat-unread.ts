import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useWindowActive } from '@/lib/window-activity/use-window-active'
import { nativeChatDockFade } from '@/components/native-chat/appearance/native-chat-dock-fade'
import {
  firstReadRecord,
  lookAtChat,
  NOTHING_UNREAD,
  sameUnreadView,
  type ReadOrder,
  type ReadRecord,
  unreadUnits,
  type UnreadUnit,
  type UnreadView
} from './read-position'
import { loadReadRecord, saveReadRecord } from './read-record-storage'

/** Row edges round to fractions, and a jump lands a row a few px under the header. */
const EDGE_TOLERANCE_PX = 8

/** A message is read once both its start and its end have been on screen: a reply taller than the
 *  chat is not read by landing at its end. */
function readEdges(
  scroller: HTMLElement,
  rowOf: (key: string) => HTMLElement | null,
  units: readonly UnreadUnit[],
  starts: Set<string>
): Set<string> {
  const view = scroller.getBoundingClientRect()
  const bottom = view.bottom - nativeChatDockFade(scroller) + EDGE_TOLERANCE_PX
  const top = view.top - EDGE_TOLERANCE_PX
  const read = new Set<string>()
  for (const { key } of units) {
    const row = rowOf(key)?.getBoundingClientRect()
    if (!row || row.height === 0) {
      continue
    }
    if (row.top >= top && row.top <= bottom) {
      starts.add(key)
    }
    if (starts.has(key) && row.bottom >= top && row.bottom <= bottom) {
      read.add(key)
    }
  }
  return read
}

type Chat = { key: string; record: ReadRecord | null; starts: Set<string>; view: UnreadView }

function openChat(key: string): Chat {
  return { key, record: loadReadRecord(key), starts: new Set(), view: NOTHING_UNREAD }
}

/** Tracks what the owner has read in one chat, kept across tabs and restarts. */
export function useChatUnread({
  chatKey,
  units,
  own,
  hasOlder,
  isShowing,
  scrollRef,
  rowOf
}: {
  /** Null where nothing is tracked. */
  chatKey: string | null
  units: readonly UnreadUnit[]
  own: readonly ReadOrder[]
  /** Older messages exist that are not loaded. */
  hasOlder: boolean
  /** The chat is in front and shows what its host holds now. */
  isShowing: boolean
  scrollRef: React.RefObject<HTMLElement | null>
  rowOf: (scroller: HTMLElement, key: string) => HTMLElement | null
}): UnreadView & { dismiss: () => void } {
  const enabled = chatKey !== null && isShowing
  const reading = useWindowActive(enabled) && enabled
  const chat = useRef<Chat | null>(null)
  const arriving = useRef(true)
  const [shown, setShown] = useState({ key: chatKey, view: NOTHING_UNREAD })
  const latest = useRef({ units, own, hasOlder, rowOf })
  useLayoutEffect(() => {
    latest.current = { units, own, hasOlder, rowOf }
  })

  const show = useCallback((key: string, view: UnreadView) => {
    setShown((previous) =>
      previous.key === key && sameUnreadView(previous.view, view) ? previous : { key, view }
    )
  }, [])

  const look = useCallback(() => {
    if (chatKey === null) {
      return
    }
    if (chat.current?.key !== chatKey) {
      chat.current = openChat(chatKey)
      arriving.current = true
    }
    const current = chat.current
    const now = latest.current
    const scroller = scrollRef.current
    if (!scroller || (now.units.length === 0 && now.own.length === 0)) {
      return
    }
    const record = current.record ?? firstReadRecord(now.own)
    const oldest = now.units[0]
    const next = lookAtChat({
      units: now.units,
      record,
      view: current.view,
      onScreen: reading
        ? readEdges(
            scroller,
            (key) => now.rowOf(scroller, key),
            unreadUnits(now.units, record),
            current.starts
          )
        : new Set(),
      arriving: reading && arriving.current,
      hasGap: now.hasOlder && oldest !== undefined && oldest.at[0] > record.through[0]
    })
    if (reading) {
      arriving.current = false
    }
    if (next.record !== current.record) {
      saveReadRecord(chatKey, next.record)
    }
    current.record = next.record
    current.view = next.view
    show(chatKey, next.view)
  }, [chatKey, reading, scrollRef, show])

  // After the follow policy has placed the new rows, so a reply that lands on screen counts as seen.
  useEffect(() => {
    if (!enabled) {
      return
    }
    const frame = requestAnimationFrame(look)
    return () => cancelAnimationFrame(frame)
  }, [enabled, look, units, hasOlder])

  useEffect(() => {
    const scroller = scrollRef.current
    if (!reading || !scroller) {
      return
    }
    let frame = 0
    const onMove = (): void => {
      if (frame === 0) {
        frame = requestAnimationFrame(() => {
          frame = 0
          look()
        })
      }
    }
    scroller.addEventListener('scroll', onMove, { passive: true })
    const resize = new ResizeObserver(onMove)
    resize.observe(scroller)
    return () => {
      cancelAnimationFrame(frame)
      scroller.removeEventListener('scroll', onMove)
      resize.disconnect()
      arriving.current = true
    }
  }, [reading, look, scrollRef])

  // A chat left and opened again starts without the divider its last visit already answered.
  useEffect(() => {
    if (!enabled) {
      return
    }
    return () => {
      const current = chat.current
      if (current?.view.settled) {
        current.view = NOTHING_UNREAD
        show(current.key, NOTHING_UNREAD)
      }
    }
  }, [enabled, show])

  const dismiss = useCallback(() => {
    const current = chat.current
    if (current?.view.settled) {
      current.view = NOTHING_UNREAD
      show(current.key, NOTHING_UNREAD)
    }
  }, [show])

  return { ...(shown.key === chatKey ? shown.view : NOTHING_UNREAD), dismiss }
}
