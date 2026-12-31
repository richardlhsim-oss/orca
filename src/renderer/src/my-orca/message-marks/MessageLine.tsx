import { cn } from '@/lib/class-names'

/** Separates one message from the next. Hidden where the "New" line stands, it keeps its room. */
export function MessageLine({ hidden = false }: { hidden?: boolean }): React.JSX.Element {
  return (
    <div
      aria-hidden
      data-message-line={hidden ? 'hidden' : 'shown'}
      className={cn('h-px w-full bg-chat-foreground/25 select-none', hidden && 'invisible')}
    />
  )
}
