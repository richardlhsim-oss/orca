import { useMemo, useState } from 'react'
import { Archive, ArchiveRestore, Bot, ChevronRight, MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { BotNeedsYouBadge } from '@/components/bots/needs-you/BotNeedsYouBadge'
import {
  useFolderAttention,
  type BotAskPanes
} from '@/components/bots/folders/bot-folder-attention'
import type { BotSidebarSelectionEntry } from '@/components/bots/sidebar/ordering/use-bot-sidebar-selection'
import { restore, useArchived } from './archive-store'

/** The end of the Bots list: everything archived, folded behind one line, each with a button back.
 *  The line still says how many of the archived bots' questions wait on the owner. */
export function ArchivedRows({
  entries,
  permissions
}: {
  entries: readonly BotSidebarSelectionEntry[]
  permissions: BotAskPanes
}): React.JSX.Element | null {
  const t = useTranslate()
  const archived = useArchived()
  const [open, setOpen] = useState(false)
  const putAway = useMemo(() => {
    const keys = new Set(archived.map(({ key }) => key))
    return entries.filter(({ id }) => keys.has(id))
  }, [archived, entries])
  const { count: needsYou } = useFolderAttention(putAway, permissions)
  const names = new Map(
    entries.map((entry) => [entry.id, entry.kind === 'bot' ? entry.bot.name : entry.group.name])
  )
  // A deleted bot has nothing to bring back.
  const rows = archived.filter(({ key, botKey }) => names.has(botKey ?? key))
  if (rows.length === 0) {
    return null
  }
  return (
    <div data-my-orca-archived="" className="flex shrink-0 flex-col pt-1">
      <Button
        type="button"
        size="xs-tight"
        variant="ghost-muted-inset"
        aria-expanded={open}
        className="h-auto min-h-6 justify-start text-left"
        onClick={() => setOpen(!open)}
      >
        <ChevronRight className={cn('mr-0.5 size-3', open && 'rotate-90')} />
        <Archive className="mr-1 size-3" />
        {t('myOrca.archive.list', 'Archived ({{total}})', { total: String(rows.length) })}
        {needsYou > 0 ? (
          <span className="mr-1 ml-auto flex">
            <BotNeedsYouBadge count={needsYou} />
          </span>
        ) : null}
      </Button>
      {open
        ? rows.map(({ key, name, botKey }) => {
            const shown = botKey ? name : (names.get(key) ?? name)
            const Icon = botKey ? MessageSquare : Bot
            const label = t('myOrca.archive.restore', 'Bring back {{name}}', { name: shown })
            return (
              <div
                key={key}
                data-my-orca-archived-row={key}
                className="flex h-7 min-w-0 items-center gap-1.5 rounded-md pr-1 pl-5 text-xs text-muted-foreground"
              >
                <Icon aria-hidden className="size-3.5 shrink-0" />
                <span className="min-w-0 flex-1 truncate" title={shown}>
                  <span className="text-foreground">{shown}</span>
                  {botKey ? ` · ${names.get(botKey)}` : null}
                </span>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={label}
                      onClick={() => restore(key)}
                    >
                      <ArchiveRestore />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={4}>
                    {t('myOrca.archive.restoreTip', 'Bring back to the list')}
                  </TooltipContent>
                </Tooltip>
              </div>
            )
          })
        : null}
    </div>
  )
}
