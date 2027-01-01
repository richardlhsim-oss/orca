import type { AgentJournalRenderItem } from '#shared/agent-session/journal/agent-session-journal-types'
import { rootAssistantProse } from '#shared/agent-session/requests/structured-agent-session-assistant-prose'
import type { BotGroupMessage, BotGroupTurn } from '#shared/bots/groups/bot-group'
import type { BotGroupLiveReader } from '#shared/bots/groups/bot-group-journal'
import {
  botGroupSavedTurnNoReplyKind,
  botGroupTurnHasSavedEnd,
  readBotGroupDisplayTurn
} from '#shared/bots/groups/bot-group-turn-end'

/** What the room reads of each bot's own chat, which holds the words of a reply without an end. */
export type GroupSessions = ReadonlyMap<
  string,
  { groupTurnItems: BotGroupLiveReader; readCurrent: boolean; hasOlder: boolean }
>

const sizes = new WeakMap<readonly AgentJournalRenderItem[], number>()

function textSize(items: readonly AgentJournalRenderItem[]): number {
  let size = sizes.get(items)
  if (size === undefined) {
    size = items.reduce((sum, item) => sum + rootAssistantProse(item).length, 0)
    sizes.set(items, size)
  }
  return size
}

/** How many characters a turn has said; null while that is not loaded. */
export function turnTextSize(turn: BotGroupTurn, sessions: GroupSessions): number | null {
  const session = sessions.get(turn.sessionId)
  const { journalItems } = readBotGroupDisplayTurn(turn, session?.groupTurnItems)
  if (journalItems.length > 0) {
    return textSize(journalItems)
  }
  const hasOwnChat = !turn.frozenItems && !turn.revoked && turn.error === undefined
  return hasOwnChat && (!session?.readCurrent || session.hasOlder) ? null : 0
}

export type GroupCutOffs = {
  /** The turns that said something before they were cut off. */
  withText: readonly string[]
  /** When the first one ended whose words are not loaded yet; null if they all are. */
  unknownFrom: number | null
}

/** The room saves no reply for a turn that was cut off, so only the bot's own chat has its words.
 *  What ended before `through` is settled already and not waited for. */
export function groupCutOffs(
  messages: readonly BotGroupMessage[],
  sessions: GroupSessions,
  through: number
): GroupCutOffs {
  const withText: string[] = []
  let unknownFrom: number | null = null
  for (const turn of messages.flatMap(({ turns }) => turns)) {
    const read = sessions.get(turn.sessionId)?.groupTurnItems
    const isCutOff =
      turn.endedAt !== undefined &&
      botGroupSavedTurnNoReplyKind(readBotGroupDisplayTurn(turn, read).turn) === 'stopped'
    if (!isCutOff) {
      continue
    }
    const size = turnTextSize(turn, sessions)
    if (size) {
      withText.push(turn.operationId)
    } else if (size === null && turn.endedAt! > through) {
      unknownFrom = Math.min(turn.endedAt!, unknownFrom ?? turn.endedAt!)
    }
  }
  return { withText, unknownFrom }
}

/** The replies being written in the room right now, from top to bottom. */
export function writingTurns(
  messages: readonly BotGroupMessage[],
  sessions: GroupSessions
): string[] {
  const isWriting = (turn: BotGroupTurn): boolean => {
    const read = sessions.get(turn.sessionId)?.groupTurnItems
    if (botGroupTurnHasSavedEnd(turn) || turn.revoked || !read) {
      return false
    }
    const { journalItems } = readBotGroupDisplayTurn(turn, read)
    return (
      journalItems.some(({ body }) => body.kind === 'turn' && body.state === 'running') &&
      textSize(journalItems) > 0
    )
  }
  return messages
    .flatMap(({ turns }) => turns)
    .filter(isWriting)
    .map(({ operationId }) => operationId)
}
