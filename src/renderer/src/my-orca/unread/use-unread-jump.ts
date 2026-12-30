import { useCallback } from 'react'
import { toast } from 'sonner'
import type { HistoryJumpResult } from '@/components/native-chat/viewport/navigation/use-native-chat-history-jump'
import { useTranslate } from '@/i18n/use-translate'
import type { ChatUnread } from './use-chat-unread'

/** One click, one message: takes the oldest unread message off the count and goes to it. */
export function useUnreadJump(
  { takeNext, putBack }: Pick<ChatUnread, 'takeNext' | 'putBack'>,
  reveal: (
    key: string,
    sequence: number | undefined,
    settled: (result: HistoryJumpResult) => void
  ) => void
): () => void {
  const t = useTranslate()
  return useCallback(() => {
    const go = (): void => {
      const next = takeNext()
      if (!next) {
        return
      }
      const [sequence] = next.at
      reveal(next.key, sequence < 1e11 ? sequence : undefined, (result) => {
        if (result === 'missing') {
          // Rewound or cleared since it was counted: there is nothing to show for it.
          go()
        } else if (result === 'failed' || result === 'budget-exhausted') {
          putBack(next)
          toast.error(t('myOrca.unread.failed', 'Could not load that message. Try again.'))
        }
      })
    }
    go()
  }, [putBack, reveal, t, takeNext])
}
