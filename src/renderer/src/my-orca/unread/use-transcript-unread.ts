import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { NativeChatTranscriptSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import { nativeChatSlotIndexOf } from '@/components/native-chat/conversation/slots/native-chat-transcript-slot-selection'
import {
  nativeChatNewRowsMarkerPlacement,
  type NativeChatNewRowsMarkerState
} from '@/components/native-chat/viewport/new-rows/native-chat-new-rows-marker'
import { stageBesideStreamedText } from '#shared/agent-session/view/structured-agent-session-streamed-text-rows'
import { nativeChatMarksNewMessages } from '#shared/native-chat/settings/native-chat-appearance-settings'
import { chatUnreadUnits } from './chat-unread-units'
import { useChatUnread } from './use-chat-unread'

const NO_STRETCH = { sequence: -1, index: 0 }
const NO_TURNS: ReadonlySet<string> = new Set()

function transcriptRow(scroller: HTMLElement, key: string): HTMLElement | null {
  return scroller.querySelector(
    `[data-native-chat-window] > [data-native-chat-row-key="${CSS.escape(key)}"]`
  )
}

/** Stands in for the official new-rows marker: same divider, driven by what was really on screen. */
export function useTranscriptUnread({
  slots,
  chatKey,
  hasOlder,
  isShowing,
  scrollRef
}: {
  slots: readonly NativeChatTranscriptSlot[]
  chatKey: string | null
  hasOlder: boolean
  isShowing: boolean
  scrollRef: React.RefObject<HTMLElement | null>
}): {
  marker: NativeChatNewRowsMarkerState | undefined
  index: number
  dismiss: () => void
  unread: readonly string[]
} {
  const marks = useAppStoreKey('settings', nativeChatMarksNewMessages)
  // A streamed text revision adds no message, so it reads as its base did.
  const laidOut = stageBesideStreamedText(slots)
  const { units, own } = useMemo(() => chatUnreadUnits(laidOut), [laidOut])
  const { divider, unread, dismiss } = useChatUnread({
    chatKey: marks ? chatKey : null,
    units,
    own,
    hasOlder,
    isShowing,
    scrollRef,
    rowOf: transcriptRow
  })
  const marker = useMemo<NativeChatNewRowsMarkerState | undefined>(() => {
    const placement =
      divider === null
        ? undefined
        : nativeChatNewRowsMarkerPlacement(
            laidOut,
            { key: divider, after: NO_STRETCH, through: NO_STRETCH },
            NO_TURNS
          )
    return placement && { ...placement, onDismiss: dismiss }
  }, [divider, laidOut, dismiss])
  return { marker, index: nativeChatSlotIndexOf(slots, marker?.key), dismiss, unread }
}
