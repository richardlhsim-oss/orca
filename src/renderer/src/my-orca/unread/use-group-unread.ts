import { useCallback, useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { BotGroupMessage } from '#shared/bots/groups/bot-group'
import { botGroupTurnHasSavedEnd } from '#shared/bots/groups/bot-group-turn-end'
import { nativeChatMarksNewMessages } from '#shared/native-chat/settings/native-chat-appearance-settings'
import {
  groupCutOffs,
  turnTextSize,
  writingTurns,
  type GroupCutOffs,
  type GroupSessions
} from './group-turn-text'
import type { LoadedChat, ReadOrder, UnreadMessage } from './read-position'
import { useReadRecord } from './read-records'
import { useChatUnread, type ChatUnread } from './use-chat-unread'
import { useWatchedReply } from './use-watched-reply'

/** A scroll by the owner cancels the room's paging, so it is asked for again. */
const ASK_AGAIN_MS = 1500

/** A room's finished and cut-off replies, ordered by when they ended: a late one lands above newer
 *  posts. */
export function groupUnreadUnits(
  messages: readonly BotGroupMessage[],
  cutOffs: GroupCutOffs
): Omit<LoadedChat, 'hasOlder'> {
  const first = messages[0]
  return {
    messages: messages.flatMap((message) =>
      message.turns.flatMap(({ operationId, endedAt, reply, answer }) =>
        endedAt !== undefined && ((reply ?? answer) || cutOffs.withText.includes(operationId))
          ? [{ key: operationId, at: [endedAt, 0] satisfies ReadOrder }]
          : []
      )
    ),
    own: messages
      .filter((message) => message.author.kind === 'owner')
      .map((message): ReadOrder => [message.createdAt, 0]),
    oldest: first ? [first.createdAt, 0] : null,
    openFrom: cutOffs.unknownFrom === null ? null : [cutOffs.unknownFrom, 0],
    unfinished: messages.flatMap(({ turns }) =>
      turns
        .filter((turn) => turn.endedAt === undefined && !botGroupTurnHasSavedEnd(turn))
        .map(({ operationId }) => operationId)
    )
  }
}

/** Replies stand below the post they answer, whenever they ended. */
export function groupPlaceOf(
  messages: readonly BotGroupMessage[],
  rowId: string
): { at: ReadOrder; isLater: (message: UnreadMessage) => boolean } | null {
  const rows = messages.flatMap((message) => [
    { id: message.id, at: message.createdAt },
    ...message.turns.map(({ operationId, endedAt }) => ({
      id: operationId,
      at: endedAt ?? message.createdAt
    }))
  ])
  const index = rows.findIndex(({ id }) => id === rowId)
  const row = rows[index]
  if (!row) {
    return null
  }
  const below = new Set(rows.slice(index + 1).map(({ id }) => id))
  return { at: [row.at, 0], isLater: ({ key }) => below.has(key) }
}

export function useGroupUnread({
  roomId,
  messages,
  sessions,
  hasOlder,
  isVisible,
  scrollRef,
  loadUntil
}: {
  roomId: string
  messages: readonly BotGroupMessage[]
  sessions: GroupSessions
  hasOlder: boolean
  isVisible: boolean
  scrollRef: React.RefObject<HTMLElement | null>
  loadUntil: (reached: () => boolean) => void
}): ChatUnread & {
  /** Messages following must not scroll past: the unread ones and those being written. */
  unpassed: readonly string[]
} {
  const marks = useAppStoreKey('settings', nativeChatMarksNewMessages)
  const chatKey = marks ? `group:${roomId}` : null
  const through = useReadRecord(chatKey)?.through[0] ?? 0
  // The sessions change with every word written; the list of cut-off replies hardly ever does.
  const cutOffs = useMemo(
    () => JSON.stringify(groupCutOffs(messages, sessions, through)),
    [messages, sessions, through]
  )
  const chat = useMemo(
    () => ({ ...groupUnreadUnits(messages, JSON.parse(cutOffs)), hasOlder }),
    [messages, cutOffs, hasOlder]
  )
  const rowOf = useCallback(
    (key: string) =>
      scrollRef.current?.querySelector<HTMLElement>(`[data-group-turn="${CSS.escape(key)}"]`) ??
      null,
    [scrollRef]
  )
  const writing = useMemo(() => writingTurns(messages, sessions), [messages, sessions])
  const tracked = useChatUnread({
    chatKey,
    chat,
    isShowing: isVisible,
    scrollRef,
    rowOf,
    loadOlder: async (isCaughtUp) => {
      loadUntil(isCaughtUp)
      await new Promise((resolve) => window.setTimeout(resolve, ASK_AGAIN_MS))
      return true
    },
    placeOf: ({ id }) => groupPlaceOf(messages, id)
  })
  useWatchedReply({
    chatKey,
    isShowing: isVisible,
    running: writing.at(-1) ?? null,
    unread: tracked.unread,
    scrollRef,
    rowOf,
    sizeOf: (key) => {
      const turn = messages
        .flatMap(({ turns }) => turns)
        .find(({ operationId }) => operationId === key)
      return turn ? turnTextSize(turn, sessions) : null
    }
  })
  return { ...tracked, unpassed: [...tracked.unread.map(({ key }) => key), ...writing] }
}
