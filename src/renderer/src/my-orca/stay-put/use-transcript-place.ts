import { useCallback, useMemo } from 'react'
import type { NativeChatTranscriptSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import { nativeChatSlotIndexOf } from '@/components/native-chat/conversation/slots/native-chat-transcript-slot-selection'
import { nativeChatTranscriptSlotRow } from '@/components/native-chat/viewport/navigation/use-native-chat-rail-jump-landing'
import { stageBesideStreamedText } from '#shared/agent-session/view/structured-agent-session-streamed-text-rows'
import type { MessageStart } from './follow-target'
import { useSentNote } from './use-sent-note'

/** What keeps a windowed chat in place: where unread messages begin, and the note for a sent one. */
export function useTranscriptPlace({
  slots,
  scrollRef,
  deliveryNotices,
  unpassed,
  rowStart
}: {
  slots: readonly NativeChatTranscriptSlot[]
  scrollRef: React.RefObject<HTMLElement | null>
  deliveryNotices: ReadonlyMap<string, { sending?: boolean }> | undefined
  unpassed: readonly string[]
  rowStart: (index: number) => number | undefined
}): {
  unreadStarts: () => readonly MessageStart[]
  startOfRow: (key: string) => number | undefined
  isSentShown: boolean
  onSend: () => void
} {
  const laidOut = stageBesideStreamedText(slots)
  const sentKeys = useMemo(
    () =>
      laidOut.flatMap((slot) =>
        slot.kind === 'message' &&
        slot.message.role === 'user' &&
        !slot.message.from &&
        !deliveryNotices?.has(slot.message.id)
          ? [slot.message.id]
          : []
      ),
    [deliveryNotices, laidOut]
  )
  const rowOf = useCallback(
    (key: string) =>
      nativeChatTranscriptSlotRow(scrollRef.current, nativeChatSlotIndexOf(laidOut, key)),
    [laidOut, scrollRef]
  )
  const { isShown, onSend } = useSentNote({ scrollRef, sentKeys, rowOf })
  const startOfRow = useCallback(
    (key: string) => rowStart(nativeChatSlotIndexOf(laidOut, key)),
    [laidOut, rowStart]
  )
  const unreadStarts = useCallback(() => {
    const scroller = scrollRef.current
    if (!scroller) {
      return []
    }
    const top = scroller.getBoundingClientRect().top - scroller.scrollTop
    return unpassed.flatMap((key) => {
      const row = rowOf(key)
      const start = row ? row.getBoundingClientRect().top - top : startOfRow(key)
      return start === undefined ? [] : [{ key, at: start }]
    })
  }, [rowOf, scrollRef, startOfRow, unpassed])
  return { unreadStarts, startOfRow, isSentShown: isShown, onSend }
}
