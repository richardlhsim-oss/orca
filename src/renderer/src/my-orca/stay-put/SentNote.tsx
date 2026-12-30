import { Check } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { NATIVE_CHAT_FLOATING_BUTTON_CLASS } from '@/components/native-chat/viewport/scroll/native-chat-floating-button'

export function SentNote({ isShown }: { isShown: boolean }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      role="status"
      data-shown={isShown}
      className={cn(
        NATIVE_CHAT_FLOATING_BUTTON_CLASS,
        'pointer-events-none shrink-0 gap-1.5 px-3 text-xs data-[shown=true]:pointer-events-none',
        !isShown && 'hidden'
      )}
    >
      {isShown ? (
        <>
          <Check aria-hidden className="size-3.5" />
          {t('myOrca.sent', 'Sent')}
        </>
      ) : null}
    </div>
  )
}
