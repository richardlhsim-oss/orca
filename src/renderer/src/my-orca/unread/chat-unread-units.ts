import type { NativeChatTranscriptSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import { nativeChatSlotKey } from '@/components/native-chat/conversation/slots/native-chat-transcript-slot-selection'
import { nativeChatRowRendersProse } from '#shared/native-chat/transcript/folding/native-chat-trailing-run'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import {
  compareReadOrder,
  type LoadedChat,
  type ReadOrder,
  type UnreadMessage
} from './read-position'

/** In a chat with a journal, a message without a place in it is still on its way there. */
export function arrivedAt(
  { journalPosition, timestamp }: NativeChatMessage,
  hasJournal: boolean
): ReadOrder | null {
  if (journalPosition) {
    return [journalPosition.sequence, journalPosition.index]
  }
  return hasJournal || timestamp === null ? null : [timestamp, 0]
}

/** Another agent's message to this one, such as a worker's report; not the card for a start. */
function isReport(message: NativeChatMessage): boolean {
  return message.role === 'user' && message.from !== undefined && !message.agentStart
}

/** The messages a chat counts: each turn's finished or cut-off reply, and each report. Tool steps, progress
 *  lines, notices from Orca and the owner's own messages are not counted. */
export function chatUnreadUnits(
  slots: readonly NativeChatTranscriptSlot[],
  hasJournal: boolean,
  cutOff: ReadonlySet<string>
): Omit<LoadedChat, 'hasOlder'> & {
  /** The reply being written at the end right now. */
  writing: string | null
} {
  const messages: UnreadMessage[] = []
  const own: ReadOrder[] = []
  const running: string[] = []
  let oldest: ReadOrder | null = null
  let openFrom: ReadOrder | null = null
  const earlier = (left: ReadOrder | null, right: ReadOrder): ReadOrder =>
    left && compareReadOrder(left, right) <= 0 ? left : right
  for (const slot of slots) {
    if (slot.kind !== 'message') {
      continue
    }
    const { message } = slot
    const at = arrivedAt(message, hasJournal)
    if (!at) {
      continue
    }
    oldest = earlier(oldest, at)
    if (message.role === 'user' && !message.from) {
      if (!message.automationRun) {
        own.push(at)
      }
      continue
    }
    if (message.role !== 'user' && slot.activeTurnIsWorking) {
      openFrom = earlier(openFrom, at)
      if (slot.drawsMessage && nativeChatRowRendersProse(message)) {
        running.push(nativeChatSlotKey(slot))
      }
      continue
    }
    if (message.queued) {
      // The agent takes it in at a later place; settling it here would count it again there.
      openFrom = earlier(openFrom, at)
    }
    if (!slot.drawsMessage) {
      continue
    }
    if (message.role === 'assistant') {
      const endsReply = (slot.endsResponse ?? !slot.continuesTurn) || cutOff.has(message.id)
      if (endsReply && nativeChatRowRendersProse(message)) {
        messages.push({ key: nativeChatSlotKey(slot), at })
      }
      continue
    }
    for (const member of slot.updates ?? [message]) {
      const memberAt = arrivedAt(member, hasJournal)
      if (memberAt && isReport(member)) {
        messages.push({ key: member.id, at: memberAt })
      }
    }
  }
  const last = slots.at(-1)
  const writing =
    last?.kind === 'message' &&
    last.activeTurnIsWorking &&
    last.message.role === 'assistant' &&
    nativeChatRowRendersProse(last.message)
      ? nativeChatSlotKey(last)
      : null
  return {
    messages,
    own,
    oldest,
    openFrom,
    running: running.filter((key) => key !== writing),
    writing
  }
}
