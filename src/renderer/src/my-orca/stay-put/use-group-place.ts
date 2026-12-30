import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import type { BotGroupMessage } from '#shared/bots/groups/bot-group'
import type { ReaderGesture } from '@/components/native-chat/viewport/scroll/native-chat-autoscroll'
import type { ChatUnread } from '../unread/use-chat-unread'
import type { MessageStart } from './follow-target'
import { useSentNote } from './use-sent-note'

type Tracked = {
  unread: ChatUnread
  scroller: HTMLElement | null
  noteSend: () => void
}

function startsOf({ unread, scroller }: Tracked): MessageStart[] {
  if (!scroller) {
    return []
  }
  const top = scroller.getBoundingClientRect().top - scroller.scrollTop
  return unread.unread.flatMap(({ key }) => {
    const row = scroller.querySelector(`[data-group-turn="${CSS.escape(key)}"]`)
    return row ? [{ key, at: row.getBoundingClientRect().top - top }] : []
  })
}

/** A room's follow policy is made before its unread replies are known, so it reads them from here. */
export function useGroupPlace(stopLoading: () => void) {
  const tracked = useRef<Tracked | null>(null)
  const follow = useMemo(
    () => ({
      onReaderScroll: (gesture?: ReaderGesture) => {
        stopLoading()
        if (gesture) {
          tracked.current?.unread.ownerScrolled()
        }
      },
      onAppScroll: (distance: number) => tracked.current?.unread.appScrolled(distance),
      onStay: () => tracked.current?.noteSend(),
      unreadStarts: () => (tracked.current ? startsOf(tracked.current) : [])
    }),
    [stopLoading]
  )
  const track = useCallback((next: Tracked) => {
    tracked.current = next
  }, [])
  return { follow, track }
}

export function useGroupTracking(
  track: (tracked: Tracked) => void,
  {
    scrollRef,
    messages,
    unread
  }: {
    scrollRef: React.RefObject<HTMLElement | null>
    messages: readonly BotGroupMessage[]
    unread: ChatUnread
  }
): boolean {
  const sentKeys = useMemo(
    () => messages.flatMap(({ author, id }) => (author.kind === 'owner' ? [id] : [])),
    [messages]
  )
  const rowOf = useCallback(
    (key: string) =>
      scrollRef.current?.querySelector(`[data-native-chat-message-id="${CSS.escape(key)}"]`) ??
      null,
    [scrollRef]
  )
  const { isShown, onSend } = useSentNote({ scrollRef, sentKeys, rowOf })
  useLayoutEffect(() => {
    track({ unread, scroller: scrollRef.current, noteSend: onSend })
  })
  return isShown
}
