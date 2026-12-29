import { useEffect, useId, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BotAvatar } from '@/components/bots/avatars/BotAvatar'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { botItemActivityAt, formatBotItemNumber } from '#shared/bots/items/bot-items'
import { NeedsYouAnswer } from './NeedsYouAnswer'
import type { NeedsYouRow } from './needs-you-list'

const DRAW_AHEAD = '800px 0px'

/** True from when the row first comes near the screen: each open row holds an editor and an item read. */
function useNearScreen(row: React.RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(false)
  useEffect(() => {
    const node = row.current
    if (!node || near) {
      return
    }
    const observer = new IntersectionObserver(
      (entries) => entries.some((entry) => entry.isIntersecting) && setNear(true),
      { root: node.closest('[data-bot-items-scroller]'), rootMargin: DRAW_AHEAD }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [near, row])
  return near
}

export function NeedsYouItem({
  row: { bot, item, gone },
  now,
  named,
  collapsed,
  onCollapse,
  onOpen,
  onAnswered
}: {
  row: NeedsYouRow
  now: number
  /** Several bots share the list: each item shows whose it is. */
  named: boolean
  collapsed: boolean
  onCollapse: (collapse: boolean) => void
  onOpen: () => void
  onAnswered: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const root = useRef<HTMLDivElement | null>(null)
  const near = useNearScreen(root)
  const bodyId = useId()
  const openLabel = t('myOrca.needsYou.open', 'Open item')
  return (
    <div
      ref={root}
      role="listitem"
      data-my-orca-needs-you-item={item.uid}
      className="flex min-w-0 shrink-0 flex-col rounded-lg border border-border"
    >
      <div className="flex items-start gap-1 p-1.5">
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-1.5 rounded-sm px-1 py-0.5 text-left hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
          onClick={() => onCollapse(!collapsed)}
        >
          <ChevronRight
            aria-hidden
            className={cn(
              'mt-[3px] size-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
              !collapsed && 'rotate-90'
            )}
          />
          <span className="min-w-0 flex-1">
            <span
              className={cn(
                'block text-[13px] leading-5 font-medium text-foreground',
                collapsed ? 'truncate' : '[overflow-wrap:anywhere]'
              )}
            >
              {item.title}
            </span>
            <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
              {named ? (
                <>
                  <BotAvatar bot={bot} className="size-4 shrink-0 rounded-full text-[9px]" />
                  <span className="min-w-0 truncate">{bot.name}</span>
                </>
              ) : null}
              <span className="shrink-0">{formatBotItemNumber(item.number)}</span>
              <span className="shrink-0">
                {formatUiShortTimeAgo(botItemActivityAt(item, now), intlLocale, now)}
              </span>
              {gone ? (
                <span role="status" className="flex shrink-0 items-center gap-1 text-foreground">
                  <Check aria-hidden className="size-3" />
                  {t('myOrca.needsYou.gone', 'No longer needs you')}
                </span>
              ) : null}
            </span>
          </span>
        </button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={openLabel}
          title={openLabel}
          onClick={onOpen}
        >
          <ArrowUpRight className="size-3.5" />
        </Button>
      </div>
      <div id={bodyId} hidden={collapsed}>
        {collapsed ? null : near ? (
          <NeedsYouAnswer bot={bot} listed={item} onAnswered={onAnswered} />
        ) : (
          <div aria-hidden className="h-60" />
        )}
      </div>
    </div>
  )
}
