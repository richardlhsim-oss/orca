import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import {
  keepFocusOnPress,
  NATIVE_CHAT_FLOATING_BUTTON_CLASS
} from '@/components/native-chat/viewport/scroll/native-chat-floating-button'

/** Counts the unread messages and goes to the first of them. */
export function UnreadJumpButton({
  unread,
  onJump
}: {
  unread: readonly string[]
  onJump: (key: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const first = unread[0]
  const shown = first !== undefined
  return (
    <button
      type="button"
      data-my-orca-unread={unread.length}
      data-shown={shown}
      inert={!shown}
      aria-hidden={!shown || undefined}
      title={t('myOrca.unread.jump', 'Go to the first unread message')}
      onMouseDown={keepFocusOnPress}
      onClick={() => {
        if (shown) {
          onJump(first)
        }
      }}
      className={cn(NATIVE_CHAT_FLOATING_BUTTON_CLASS, 'shrink-0 gap-2 px-3 text-xs')}
    >
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-chat-unread" />
      {t('myOrca.unread.count', '{{value0}} unread', { value0: unread.length })}
    </button>
  )
}
