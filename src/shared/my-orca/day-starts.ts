import type { NativeChatMessage } from '../native-chat/native-chat-types'
import { nativeChatRowRendersContent } from '../native-chat/transcript/row-content/native-chat-row-content'

/** The first message of a day, so a window can list days whose messages it has not loaded. */
export type DayStart = { itemId: string; sequence: number; timestamp: number }

/** Each day's first message, by this computer's days: a message to the agent, or an answer whose
 *  turn nobody's message opened. */
export function dayStarts(
  transcript: readonly NativeChatMessage[],
  turnKeys: readonly (string | undefined)[],
  sequences: ReadonlyMap<string, number>,
  withdrawn: ReadonlySet<string>
): DayStart[] {
  const starts: DayStart[] = []
  const turns = new Set<string>()
  let day = ''
  for (const [index, message] of transcript.entries()) {
    const turnKey = turnKeys[index]
    const opensTurn = turnKey !== undefined && !turns.has(turnKey)
    const sequence = sequences.get(message.id)
    if (
      (message.role !== 'user' && !opensTurn) ||
      message.role === 'system' ||
      message.mergedInto !== undefined ||
      message.timestamp === null ||
      sequence === undefined ||
      withdrawn.has(message.id) ||
      !nativeChatRowRendersContent(message.blocks)
    ) {
      continue
    }
    if (turnKey !== undefined) {
      turns.add(turnKey)
    }
    const date = new Date(message.timestamp).toDateString()
    if (date !== day) {
      day = date
      starts.push({ itemId: message.id, sequence, timestamp: message.timestamp })
    }
  }
  return starts
}
