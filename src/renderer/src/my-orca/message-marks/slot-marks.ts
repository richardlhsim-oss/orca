import type {
  NativeChatMessageSlot,
  NativeChatTranscriptSlot
} from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import { NATIVE_CHAT_ACTIVITY_ROW_GAP_PX } from '@/components/native-chat/conversation/slots/native-chat-activity-row-joins'
import {
  NATIVE_CHAT_ROW_GAP_PX,
  type NativeChatRowTypography
} from '@/components/native-chat/viewport/virtualization/native-chat-row-height-estimate'
import { nativeChatProseToMarkdown } from '#shared/native-chat/transcript/row-content/native-chat-prose'
import { deriveNativeChatRowContent } from '#shared/native-chat/transcript/row-content/native-chat-row-content'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'

/** What a transcript row draws to set messages apart. Flat, so an unchanged row stays equal. */
export type MessageMarks = {
  /** The next row starts another message, so a line ends this one. */
  lineBelow?: boolean
  /** Under such a line. */
  startsMessage?: boolean
  /** This row holds a message and the bar that starts the reply to it. */
  lineAboveBar?: boolean
  /** When this row starts an agent's message that has no bar to carry the time. */
  startedAtStamp?: number
  /** When the agent's message this row ends was finished; null when nobody stored it. */
  endedAt?: number | null
  /** The height these add to the row's estimate. */
  marksHeight?: number
}

/** A line and the row gap above it. */
const LINE_PX = NATIVE_CHAT_ROW_GAP_PX + 1
/** A start time over a row: its own line and the small gap under it. */
const START_STAMP_PX = 24
/** The owner's start time over the bubble. */
export const OWN_STAMP_PX = 18

const LONG_MESSAGE_LINES = 10
const BUBBLE_CHARS_PER_LINE = 80

/** Whether the owner's message is long enough that its start is out of sight from its end. */
export function isLongMessage(text: string): boolean {
  let lines = 0
  for (const line of text.split('\n')) {
    lines += Math.max(1, Math.ceil(line.length / BUBBLE_CHARS_PER_LINE))
    if (lines > LONG_MESSAGE_LINES) {
      return true
    }
  }
  return false
}

function isOwn(message: NativeChatMessage): boolean {
  return message.role === 'user' && message.from === undefined && !message.automationRun
}

function drawsOwnStamp(slot: NativeChatMessageSlot): boolean {
  if (!slot.drawsMessage || !isOwn(slot.message) || slot.message.timestamp === null) {
    return false
  }
  const { prose, hasImages } = deriveNativeChatRowContent(slot.message.blocks)
  return hasImages || nativeChatProseToMarkdown(prose, 1).length > 0
}

/** Text or work of an agent, or a report that opens a turn; not a notice or an update between. */
function isAgentStep(slot: NativeChatMessageSlot, opensTurn: boolean): boolean {
  const { role } = slot.message
  return (
    slot.drawsMessage &&
    role !== 'system' &&
    (role !== 'user' || opensTurn) &&
    !slot.itemNotes &&
    !slot.updates &&
    !slot.needsYou
  )
}

/** When the reply that ends a turn was finished, from what was stored about the turn. */
function turnEndedAt(status: NativeChatMessageSlot['status']): number | null | undefined {
  if (!status || status.workedSeconds === null) {
    return undefined
  }
  return status.startedAt === null ? null : status.startedAt + status.workedSeconds * 1000
}

/**
 * Finds where each message starts: the owner's, a report or run that opens a turn, and an agent's
 * answer, which runs from its bar (or first step) to its last. Notices and mail inside a turn are
 * steps of it. Runs last, over the rows as drawn.
 */
export function markMessages(
  drawn: readonly NativeChatTranscriptSlot[],
  typography?: Pick<NativeChatRowTypography, 'spacingScale'>
): void {
  const scale = typography?.spacingScale ?? 1
  const endByTurn = new Map<string, number | null>()
  let previous: NativeChatMessageSlot | undefined
  /** The message being read down: whose, and in which turn. */
  let open: { own: boolean; turnKey: string | undefined } | undefined
  const add = (slot: NativeChatMessageSlot, px: number): void => {
    slot.marksHeight = (slot.marksHeight ?? 0) + px * scale
    slot.estimatedHeight += px * scale
  }
  for (const slot of drawn) {
    if (slot.kind !== 'message') {
      continue
    }
    const { message, turnKey, status, drawsMessage } = slot
    const ended = turnEndedAt(status)
    if (turnKey !== undefined && ended !== undefined) {
      endByTurn.set(turnKey, ended)
    }
    const own = drawsMessage && isOwn(message)
    const opensTurn = turnKey !== undefined && turnKey !== open?.turnKey
    const step = !own && isAgentStep(slot, opensTurn)
    const barFirst = status !== undefined && (slot.statusAbove === true || !drawsMessage)
    const starts = own || barFirst || (step && (open === undefined || open.own || opensTurn))
    if (starts && previous) {
      previous.lineBelow = true
      add(previous, LINE_PX)
      slot.startsMessage = true
      if (slot.followsActivity) {
        slot.followsActivity = false
        slot.estimatedHeight += (NATIVE_CHAT_ROW_GAP_PX - NATIVE_CHAT_ACTIVITY_ROW_GAP_PX) * scale
      }
    }
    if (status && !barFirst) {
      slot.lineAboveBar = true
      add(slot, LINE_PX)
    }
    if (drawsOwnStamp(slot)) {
      add(slot, OWN_STAMP_PX)
    }
    // At the top of what is loaded the message may have started further up.
    if (
      starts &&
      open !== undefined &&
      !barFirst &&
      message.role === 'assistant' &&
      message.timestamp !== null
    ) {
      slot.startedAtStamp = message.timestamp
      add(slot, START_STAMP_PX)
    }
    if (starts || status) {
      open = { own: own && !status, turnKey }
    }
    if (message.role === 'assistant' && drawsMessage) {
      const end = turnKey === undefined ? undefined : endByTurn.get(turnKey)
      slot.endedAt = end === undefined ? message.timestamp : end
    }
    previous = slot
  }
}
