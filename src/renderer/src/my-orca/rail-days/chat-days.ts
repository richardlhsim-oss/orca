import type { NativeChatTranscriptSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import type { NativeChatRailOutlineEntry } from '@/components/native-chat/viewport/rail/native-chat-message-rail-items'
import { storedDate } from '../message-marks/chat-stamp'

export type ChatDay = {
  key: string
  /** The day's first message. */
  id: string
  sequence?: number
  timestamp: number
  /** The first of the owner's messages from there on, whose mark the date stands beside. */
  markId: string | null
}

type Start = { id: string; sequence?: number; timestamp: number | null; own: boolean }

function loadedStarts(slots: readonly NativeChatTranscriptSlot[], isWhole: boolean): Start[] {
  return slots.flatMap((slot, index): Start[] => {
    if (slot.kind !== 'message') {
      return []
    }
    const { message, status } = slot
    const own = message.role === 'user' && !message.from && !message.automationRun
    const starts = own || slot.startsMessage === true || (isWhole && index === 0)
    // An answer's first row can be a step that started a little after the turn did.
    const timestamp = message.role === 'user' ? message.timestamp : status?.startedAt
    return starts ? [{ id: message.id, timestamp: timestamp ?? message.timestamp, own }] : []
  })
}

/** Every day the chat has messages on, oldest first: from the host's list for what is not loaded,
 *  then from the rows. */
export function chatDays(
  older: readonly NativeChatRailOutlineEntry[] | null,
  slots: readonly NativeChatTranscriptSlot[],
  /** Nothing comes before the first row. */
  isWhole: boolean,
  dayKey: (date: Date) => string
): ChatDay[] {
  const starts: Start[] = (older ?? []).map(({ id, sequence, timestamp, dayStartOnly }) => ({
    id,
    sequence,
    timestamp,
    own: dayStartOnly !== true
  }))
  const listed = new Set(starts.map(({ id }) => id))
  starts.push(...loadedStarts(slots, isWhole).filter(({ id }) => !listed.has(id)))
  const days = new Map<string, ChatDay>()
  let unmarked: ChatDay[] = []
  for (const { id, sequence, timestamp, own } of starts) {
    const date = storedDate(timestamp)
    const key = date && dayKey(date)
    if (date && key !== null && !days.has(key)) {
      const day = { key, id, sequence, timestamp: date.getTime(), markId: null }
      days.set(key, day)
      unmarked.push(day)
    }
    if (own) {
      for (const day of unmarked) {
        day.markId = id
      }
      unmarked = []
    }
  }
  return [...days.values()]
}

/** The marks the rail must keep for its dates when it cannot draw one per message. */
export function marksOfDays(days: readonly ChatDay[], maxMarks: number): (string | null)[] {
  const share = Math.max(2, Math.floor(maxMarks / 2))
  const step = Math.max(1, (days.length - 1) / (share - 1))
  const kept = Array.from({ length: Math.min(share, days.length) }, (_, at) =>
    Math.round(at * step)
  )
  return kept.map((index) => days[index]?.markId ?? null)
}

/** The height of one date, and so the least distance between two. */
export const DAY_LABEL_PX = 12
/** How far a date may stand below its mark to make room for the one before it. */
const MAX_SHIFT_PX = 8

/**
 * Places the dates beside their marks without two overlapping. The first and the latest always
 * show; between them, as many as fit close to their own mark. `at` is where each one's mark is.
 */
export function placeDayLabels(at: readonly number[]): { index: number; y: number }[] {
  const last = at.length - 1
  if (last < 0) {
    return []
  }
  const placed = [{ index: 0, y: at[0]! }]
  if (last === 0) {
    return placed
  }
  const nextY = (index: number): number => Math.max(at[index]!, placed.at(-1)!.y + DAY_LABEL_PX)
  for (let index = 1; index < last; index += 1) {
    const y = nextY(index)
    if (y - at[index]! <= MAX_SHIFT_PX && y + DAY_LABEL_PX <= at[last]! + MAX_SHIFT_PX) {
      placed.push({ index, y })
    }
  }
  placed.push({ index: last, y: nextY(last) })
  return placed
}
