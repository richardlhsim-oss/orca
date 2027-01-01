import { useCallback, useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { NativeChatTranscriptSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import {
  nativeChatSlotIndexOf,
  nativeChatSlotKeyAt
} from '@/components/native-chat/conversation/slots/native-chat-transcript-slot-selection'
import type { NativeChatNewRowsMarkerState } from '@/components/native-chat/viewport/new-rows/native-chat-new-rows-marker'
import { nativeChatTranscriptSlotRow } from '@/components/native-chat/viewport/navigation/use-native-chat-rail-jump-landing'
import { stageBesideStreamedText } from '#shared/agent-session/view/structured-agent-session-streamed-text-rows'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import { nativeChatMarksNewMessages } from '#shared/native-chat/settings/native-chat-appearance-settings'
import { arrivedAt, chatUnreadUnits } from './chat-unread-units'
import { cutOffReplies } from './cut-off-replies'
import { compareReadOrder } from './read-position'
import { useChatUnread, type ChatUnread } from './use-chat-unread'
import { useWatchedReply } from './use-watched-reply'

function noop(): void {}

/** The /clears a tab has seen end its key, and a reopened tab counts them from 0 again. */
function withoutClearCount(chatKey: string | null): string | null {
  return chatKey?.replace(/:\d+$/, ':0') ?? null
}

function textSize({ blocks }: NativeChatMessage): number {
  return blocks.reduce((sum, block) => sum + (block.type === 'text' ? block.text.length : 0), 0)
}

/** Stands in for the official new-rows marker: the same line, above the oldest unread message. */
export function useTranscriptUnread({
  slots,
  conversation,
  chatKey,
  hasJournal,
  hasOlder,
  isShowing,
  scrollRef,
  loadOlder
}: {
  slots: readonly NativeChatTranscriptSlot[]
  /** Every message, also the steps a finished turn folds away. */
  conversation: readonly NativeChatMessage[]
  chatKey: string | null
  hasJournal: boolean
  hasOlder: boolean
  isShowing: boolean
  scrollRef: React.RefObject<HTMLElement | null>
  loadOlder: () => Promise<boolean>
}): ChatUnread & {
  marker: NativeChatNewRowsMarkerState | undefined
  /** The slot drawing the line, or -1. */
  index: number
  /** Messages following must not scroll past: the unread ones and the one being written. */
  unpassed: readonly string[]
} {
  const marks = useAppStoreKey('settings', nativeChatMarksNewMessages)
  // A streamed text revision adds no message, so it reads as its base did.
  const laidOut = stageBesideStreamedText(slots)
  const cutOff = useMemo(() => cutOffReplies(conversation), [conversation])
  const { writing, ...loaded } = useMemo(
    () => chatUnreadUnits(laidOut, hasJournal, cutOff),
    [laidOut, hasJournal, cutOff]
  )
  const { messages, own, oldest, openFrom, running } = loaded
  const chat = useMemo(
    () => ({ messages, own, oldest, openFrom, running, hasOlder }),
    [messages, own, oldest, openFrom, running, hasOlder]
  )
  const rowOf = useCallback(
    (key: string): HTMLElement | null => {
      const index = nativeChatSlotIndexOf(slots, key)
      const slot = slots[index]
      const row = slot ? nativeChatTranscriptSlotRow(scrollRef.current, index) : null
      return slot?.kind === 'message' && slot.updates
        ? (row?.querySelector<HTMLElement>(
            `[data-native-chat-bot-fold-member="${CSS.escape(key)}"]`
          ) ?? null)
        : row
    },
    [scrollRef, slots]
  )
  const tracked = useChatUnread({
    chatKey: marks ? withoutClearCount(chatKey) : null,
    chat,
    isShowing,
    scrollRef,
    rowOf,
    loadOlder,
    placeOf: ({ id, isWhole }) => {
      const slot = isWhole ? slots[nativeChatSlotIndexOf(slots, id)] : undefined
      // A fold's own row stands for all of its messages, oldest first.
      const message =
        (slot?.kind === 'message' && slot.updates?.at(-1)) ||
        conversation.find((other) => other.id === id)
      const at = message && arrivedAt(message, hasJournal)
      return at ? { at, isLater: (other) => compareReadOrder(other.at, at) > 0 } : null
    }
  })
  const { unread } = tracked
  useWatchedReply({
    chatKey: marks && hasJournal ? withoutClearCount(chatKey) : null,
    isShowing,
    running: writing,
    unread,
    scrollRef,
    rowOf,
    sizeOf: (key) => {
      const slot = slots[nativeChatSlotIndexOf(slots, key)]
      return slot?.kind === 'message' ? textSize(slot.message) : null
    }
  })
  const index = nativeChatSlotIndexOf(slots, unread[0]?.key)
  const lineKey = nativeChatSlotKeyAt(slots, index)
  const marker = useMemo<NativeChatNewRowsMarkerState | undefined>(
    () => (lineKey === null ? undefined : { key: lineKey, place: 'above-row', onDismiss: noop }),
    [lineKey]
  )
  const unpassed = useMemo(
    () => [...unread.map(({ key }) => key), ...(writing ? [writing] : [])],
    [unread, writing]
  )
  return { ...tracked, marker, index, unpassed }
}
