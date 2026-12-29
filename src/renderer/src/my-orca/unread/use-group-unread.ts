import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { BotGroupMessage } from '#shared/bots/groups/bot-group'
import { nativeChatMarksNewMessages } from '#shared/native-chat/settings/native-chat-appearance-settings'
import type { ReadOrder, UnreadUnit } from './read-position'
import { useChatUnread } from './use-chat-unread'

/** A room's finished replies, ordered by when they ended: a late one lands above newer posts. */
export function groupUnreadUnits(messages: readonly BotGroupMessage[]): {
  units: UnreadUnit[]
  own: ReadOrder[]
} {
  return {
    units: messages.flatMap((message) =>
      message.turns
        .filter((turn) => Boolean(turn.reply ?? turn.answer))
        .map((turn): UnreadUnit => ({
          key: turn.operationId,
          at: [turn.endedAt ?? message.createdAt, 0]
        }))
    ),
    own: messages
      .filter((message) => message.author.kind === 'owner')
      .map((message): ReadOrder => [message.createdAt, 0])
  }
}

function groupTurn(scroller: HTMLElement, key: string): HTMLElement | null {
  return scroller.querySelector(`[data-group-turn="${CSS.escape(key)}"]`)
}

export function useGroupUnread({
  roomId,
  messages,
  hasOlder,
  isVisible,
  scrollRef
}: {
  roomId: string
  messages: readonly BotGroupMessage[]
  hasOlder: boolean
  isVisible: boolean
  scrollRef: React.RefObject<HTMLElement | null>
}): { divider: string | null; unread: readonly string[]; dismiss: () => void } {
  const marks = useAppStoreKey('settings', nativeChatMarksNewMessages)
  const { units, own } = useMemo(() => groupUnreadUnits(messages), [messages])
  return useChatUnread({
    chatKey: marks ? `group:${roomId}` : null,
    units,
    own,
    hasOlder,
    isShowing: isVisible,
    scrollRef,
    rowOf: groupTurn
  })
}
