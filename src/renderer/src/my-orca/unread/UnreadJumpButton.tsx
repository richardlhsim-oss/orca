import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import {
  keepFocusOnPress,
  NATIVE_CHAT_FLOATING_BUTTON_CLASS
} from '@/components/native-chat/viewport/scroll/native-chat-floating-button'

/** Counts the unread messages; each click goes to the next one, oldest first. */
export function UnreadJumpButton({
  count,
  isCounting,
  onNext
}: {
  count: number
  isCounting: boolean
  onNext: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const shown = count > 0
  return (
    <button
      type="button"
      data-my-orca-unread={count}
      data-shown={shown}
      inert={!shown}
      aria-hidden={!shown || undefined}
      title={
        isCounting
          ? t(
              'myOrca.unread.counting',
              'Go to the next unread message. Older ones are still loading.'
            )
          : t('myOrca.unread.jump', 'Go to the next unread message')
      }
      onMouseDown={keepFocusOnPress}
      onClick={onNext}
      className={cn(NATIVE_CHAT_FLOATING_BUTTON_CLASS, 'shrink-0 gap-2 px-3 text-xs')}
    >
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-chat-unread" />
      {isCounting
        ? t('myOrca.unread.countAtLeast', '{{value0}}+ unread', { value0: count })
        : t('myOrca.unread.count', '{{value0}} unread', { value0: count })}
    </button>
  )
}
