import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import type { NativeChatTranscriptSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import type { HistoryJumpResult } from '@/components/native-chat/viewport/navigation/use-native-chat-history-jump'
import type { NativeChatRailOutlineEntry } from '@/components/native-chat/viewport/rail/native-chat-message-rail-items'
import { stageBesideStreamedText } from '#shared/agent-session/view/structured-agent-session-streamed-text-rows'
import { useChatStampFormats } from '../message-marks/use-chat-stamp-formats'
import { chatDays, type ChatDay } from './chat-days'

/** The days of a chat for its rail, and the way to a day's first message. */
export function useRailDays(
  slots: readonly NativeChatTranscriptSlot[],
  older: readonly NativeChatRailOutlineEntry[] | null,
  hasOlder: boolean,
  reveal: (
    id: string,
    sequence: number | undefined,
    settled: (result: HistoryJumpResult) => void
  ) => void
): { days: ChatDay[]; goToDay: (day: ChatDay, settled: () => void) => void } {
  const { dayKey } = useChatStampFormats()
  // Streamed words start no message.
  const laidOut = stageBesideStreamedText(slots)
  const days = useMemo(
    () => chatDays(older, laidOut, !hasOlder, dayKey),
    [older, laidOut, hasOlder, dayKey]
  )
  const latest = useRef({ days, reveal })
  useLayoutEffect(() => {
    latest.current = { days, reveal }
  }, [days, reveal])
  const goToDay = useCallback((day: ChatDay, settled: () => void) => {
    latest.current.reveal(day.id, day.sequence, (result) => {
      settled()
      // The host can name a message this chat does not draw; with the day loaded, its rows decide.
      const drawn = latest.current.days.find(({ key }) => key === day.key)
      if (result === 'missing' && drawn && drawn.id !== day.id) {
        latest.current.reveal(drawn.id, drawn.sequence, () => undefined)
      }
    })
  }, [])
  return { days, goToDay }
}
