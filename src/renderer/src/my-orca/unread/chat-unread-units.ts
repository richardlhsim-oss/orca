import type { NativeChatTranscriptSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import { nativeChatSlotKey } from '@/components/native-chat/conversation/slots/native-chat-transcript-slot-selection'
import { nativeChatSlotJournalPosition } from '@/components/native-chat/viewport/new-rows/native-chat-new-rows-marker'
import { nativeChatRowRendersProse } from '#shared/native-chat/transcript/folding/native-chat-trailing-run'
import type { ReadOrder, UnreadUnit } from './read-position'

/** The messages in a chat that can be unread, and where the owner's own ones stand. Tool work is
 *  not a message, nor is a notice from Orca. */
export function chatUnreadUnits(slots: readonly NativeChatTranscriptSlot[]): {
  units: UnreadUnit[]
  own: ReadOrder[]
} {
  const units: UnreadUnit[] = []
  const own: ReadOrder[] = []
  const writer = slots.findLast(
    (slot) => slot.kind === 'message' && slot.activeTurnIsWorking && slot.message.role !== 'user'
  )
  for (const slot of slots) {
    if (slot.kind !== 'message' || !slot.drawsMessage) {
      continue
    }
    const { message } = slot
    const journal = nativeChatSlotJournalPosition(slot)
    const at: ReadOrder | null = journal
      ? [journal.sequence, journal.index]
      : message.timestamp === null
        ? null
        : [message.timestamp, 0]
    if (!at) {
      continue
    }
    if (message.role === 'user' && message.from === undefined) {
      own.push(at)
    } else if (
      (message.role !== 'system' && nativeChatRowRendersProse(message)) ||
      slot.receipt ||
      slot.itemNotes
    ) {
      units.push({
        key: nativeChatSlotKey(slot),
        at,
        ...(slot === writer ? { growing: true } : {})
      })
    }
  }
  return { units, own }
}
