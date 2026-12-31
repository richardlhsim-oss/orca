import { useMemo, useSyncExternalStore } from 'react'
import { useIntlLocale } from '@/i18n/use-translate'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { getNativeChatMessageDay } from '#shared/native-chat/transcript/messages/native-chat-message-time'
import { chatStampFormats } from './chat-stamp'

let hour12: boolean | undefined
const listeners = new Set<() => void>()

function readClock(): void {
  void window.api.app.usesTwelveHourClock?.().then(
    (twelve) => {
      if (twelve !== hour12) {
        hour12 = twelve
        listeners.forEach((listener) => listener())
      }
    },
    () => undefined
  )
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    readClock()
    // The setting can change while Orca runs.
    window.addEventListener('focus', readClock)
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      window.removeEventListener('focus', readClock)
    }
  }
}

export function useChatStampFormats(): ReturnType<typeof chatStampFormats> {
  const locale = useIntlLocale()
  const { timeZone } = useNowSnapshot(30_000, getNativeChatMessageDay)
  const twelve = useSyncExternalStore(subscribe, () => hour12)
  return useMemo(
    () => chatStampFormats({ locale, timeZone, hour12: twelve }),
    [locale, timeZone, twelve]
  )
}
