import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'
import { storedDate } from '@/my-orca/message-marks/chat-stamp'
import { useChatStampFormats } from '@/my-orca/message-marks/use-chat-stamp-formats'

/** The full spoken time a timestamp shows, for a control that names its row by words and time. */
export function useNativeChatMessageTimeLabel(timestamp: number | null | undefined): string | null {
  const formats = useChatStampFormats()
  const date = storedDate(timestamp)
  return date && formats.full(date)
}

export function NativeChatMessageTimestamp({
  timestamp,
  focusable = false,
  className
}: {
  timestamp: number | null | undefined
  focusable?: boolean
  className?: string
}): React.JSX.Element | null {
  const formats = useChatStampFormats()
  const date = storedDate(timestamp)
  if (date === null) {
    return null
  }
  const fullLabel = formats.full(date)

  return (
    <Tooltip>
      {/* The label already carries the full date in every reading mode; the tooltip would repeat it. */}
      <TooltipTrigger asChild aria-describedby={undefined}>
        <time
          dateTime={date.toISOString()}
          data-native-chat-find-skip
          aria-label={fullLabel}
          tabIndex={focusable ? 0 : undefined}
          className={cn(
            'rounded-md text-xs whitespace-nowrap select-none text-chat-foreground-faint tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            className
          )}
        >
          {formats.short(date)}
        </time>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {fullLabel}
      </TooltipContent>
    </Tooltip>
  )
}
