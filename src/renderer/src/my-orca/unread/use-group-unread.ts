import { useCallback, useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { BotGroupMessage } from '#shared/bots/groups/bot-group'
import { nativeChatMarksNewMessages } from '#shared/native-chat/settings/native-chat-appearance-settings'
import type { LoadedChat, ReadOrder, UnreadMessage } from './read-position'
import { useChatUnread, type ChatUnread } from './use-chat-unread'

/** A scroll by the owner cancels the room's paging, so it is asked for again. */
const ASK_AGAIN_MS = 1500

/** A room's finished replies, ordered by when they ended: a late one lands above newer posts. */
export function groupUnreadUnits(
  messages: readonly BotGroupMessage[]
): Omit<LoadedChat, 'hasOlder'> {
  const first = messages[0]
  return {
    messages: messages.flatMap((message) =>
      message.turns.flatMap(({ operationId, endedAt, reply, answer }) =>
        endedAt !== undefined && (reply ?? answer)
          ? [{ key: operationId, at: [endedAt, 0] satisfies ReadOrder }]
          : []
      )
    ),
    own: messages
      .filter((message) => message.author.kind === 'owner')
      .map((message): ReadOrder => [message.createdAt, 0]),
    oldest: first ? [first.createdAt, 0] : null,
    openFrom: null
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
  hasOlder,
  isVisible,
  scrollRef,
  loadUntil
}: {
  roomId: string
  messages: readonly BotGroupMessage[]
  hasOlder: boolean
  isVisible: boolean
  scrollRef: React.RefObject<HTMLElement | null>
  loadUntil: (reached: () => boolean) => void
}): ChatUnread {
  const marks = useAppStoreKey('settings', nativeChatMarksNewMessages)
  const chat = useMemo(() => ({ ...groupUnreadUnits(messages), hasOlder }), [messages, hasOlder])
  const rowOf = useCallback(
    (key: string) =>
      scrollRef.current?.querySelector<HTMLElement>(`[data-group-turn="${CSS.escape(key)}"]`) ??
      null,
    [scrollRef]
  )
  return useChatUnread({
    chatKey: marks ? `group:${roomId}` : null,
    chat,
    isShowing: isVisible,
    scrollRef,
    rowOf,
    loadOlder: async (isCaughtUp) => {
      loadUntil(isCaughtUp)
      await new Promise((resolve) => window.setTimeout(resolve, ASK_AGAIN_MS))
      return true
    },
    placeOf: (rowId) => groupPlaceOf(messages, rowId)
  })
}
