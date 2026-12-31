import { useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { NativeChatRailItem } from '@/components/native-chat/viewport/rail/native-chat-message-rail-items'
import {
  railWheelHeight,
  railWheelY
} from '@/components/native-chat/viewport/rail/native-chat-rail-wheel'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useChatStampFormats } from '../message-marks/use-chat-stamp-formats'
import { DAY_LABEL_PX, placeDayLabels, type ChatDay } from './chat-days'

/** The dates beside the message rail: each at the first message of its day. */
export function RailDays({
  days,
  ticks,
  positions,
  onSelect
}: {
  days: readonly ChatDay[]
  /** The rail's marks as drawn, and where each message sits among all it knows. */
  ticks: readonly (NativeChatRailItem | undefined)[]
  positions: ReadonlyMap<string, number>
  onSelect: (day: ChatDay, settled: () => void) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const formats = useChatStampFormats()
  const [pending, setPending] = useState<string | null>(null)
  const count = ticks.length
  const height = railWheelHeight(count)
  const markY = ({ markId }: ChatDay): number => {
    const position = markId === null ? undefined : positions.get(markId)
    const slot =
      position === undefined
        ? -1
        : ticks.findIndex((tick) => tick !== undefined && positions.get(tick.id)! >= position)
    const mark = slot === -1 ? count - 1 : slot
    return (railWheelY(mark, count) + railWheelY(mark + 1, count)) / 2
  }
  const labels = placeDayLabels(days.map(markY))
  const last = labels.at(-1)
  if (count === 0 || !last) {
    return null
  }
  const go = (day: ChatDay): void => {
    setPending(day.key)
    onSelect(day, () => setPending((current) => (current === day.key ? null : current)))
  }
  const top = (y: number): string =>
    `calc(50% + ${Math.round(y - height / 2 - DAY_LABEL_PX / 2)}px)`
  return (
    <nav aria-label={t('myOrca.railDays.label', 'Days in this chat')}>
      {labels.map(({ index, y }) => {
        const day = days[index]!
        const date = new Date(day.timestamp)
        return (
          <Tooltip key={day.key}>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-chat-day={day.key}
                aria-busy={pending === day.key || undefined}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => go(day)}
                style={{ top: top(y), height: DAY_LABEL_PX }}
                className={cn(
                  'pointer-events-auto absolute right-8.5 cursor-pointer rounded-sm px-0.5 text-2xs leading-3 text-chat-foreground-faint tabular-nums select-none hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  pending === day.key && 'motion-safe:animate-pulse'
                )}
              >
                {formats.day(date)}
              </button>
            </TooltipTrigger>
            <TooltipContent side="left" sideOffset={4}>
              {formats.full(date)}
            </TooltipContent>
          </Tooltip>
        )
      })}
      {labels.length < days.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-xs"
              aria-label={t('myOrca.railDays.all', 'Show all days')}
              style={{ top: top(last.y + DAY_LABEL_PX) }}
              className="pointer-events-auto absolute right-9.5 h-4"
            >
              <MoreHorizontal className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="left"
            align="end"
            className="scrollbar-sleek max-h-80 overflow-y-auto"
          >
            {days.map((day) => (
              <DropdownMenuItem key={day.key} className="tabular-nums" onSelect={() => go(day)}>
                {formats.dated(new Date(day.timestamp))}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </nav>
  )
}
