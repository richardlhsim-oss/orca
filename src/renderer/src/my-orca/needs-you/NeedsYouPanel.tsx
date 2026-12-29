import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownAZ, ChevronsDownUp, ChevronsUpDown, Clock, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { BotItemsLoading } from '@/components/bots/items/list/BotItemsLoading'
import { BotItemsReadFailed } from '@/components/bots/items/list/BotItemsReadFailed'
import { BotItemOfflineContext } from '@/components/bots/items/bot-item-offline-context'
import { useTranslate } from '@/i18n/use-translate'
import { botRefKey } from '@/lib/bot-hosts'
import type { Bot } from '#shared/bot-types'
import type { BotItem } from '#shared/bots/items/bot-items'
import { NeedsYouItem } from './NeedsYouItem'
import {
  isCollapsed,
  matchesNeedsYou,
  needsYouRows,
  sameNeedsYouRows,
  settleNeedsYou,
  sortNeedsYou,
  withCollapsed
} from './needs-you-list'
import { useNeedsYouPreferences } from './needs-you-preferences'
import { useLatestComments } from './use-latest-comments'
import { useListHold } from './use-list-hold'

export type NeedsYouView = 'needs-you' | 'all'

export function NeedsYouSwitch({
  view,
  onView,
  count
}: {
  view: NeedsYouView
  onView: (view: NeedsYouView) => void
  count: number
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <ToggleGroup
      type="single"
      variant="segmented-card"
      size="xs"
      value={view}
      aria-label={t('myOrca.needsYou.view', 'Items to show')}
      data-my-orca-needs-you-switch=""
      onValueChange={(next) => {
        if (next === 'needs-you' || next === 'all') {
          onView(next)
        }
      }}
    >
      <ToggleGroupItem value="needs-you">
        {t('myOrca.needsYou.needsYou', 'Needs you')}
        {count > 0 ? <span className="tabular-nums">{count}</span> : null}
      </ToggleGroupItem>
      <ToggleGroupItem value="all">{t('myOrca.needsYou.all', 'All items')}</ToggleGroupItem>
    </ToggleGroup>
  )
}

/** Only the items that need the owner, each answered in place. */
export function NeedsYouPanel({
  items,
  botOf,
  named = false,
  now,
  read,
  offline,
  otherRequests,
  focusUid,
  onOpen,
  onShowAll
}: {
  items: readonly BotItem[]
  botOf: (item: BotItem) => Bot
  named?: boolean
  now: number
  read: { state: 'loading' | 'failed' | 'ready'; retry: () => void }
  offline: boolean
  /** Orca's own requests (approvals, sign-ins), which only the full list shows. */
  otherRequests: number
  /** The item Back returned from. */
  focusUid: string | null
  onOpen: (item: BotItem) => void
  onShowAll: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { sort, setSort, collapsed, setCollapsed } = useNeedsYouPreferences()
  const [query, setQuery] = useState('')
  const { held, answered, listProps } = useListHold()
  const list = useRef<HTMLDivElement | null>(null)
  const rows = useMemo(() => needsYouRows(items, botOf), [items, botOf])
  const comments = useLatestComments(rows, query.trim() !== '')
  const next = sortNeedsYou(
    rows.filter(({ item }) => matchesNeedsYou(item, comments.textOf(item.uid), query)),
    sort,
    now
  )
  const [shown, setShown] = useState<typeof next>(next)
  const settled = settleNeedsYou(shown, next, held)
  if (!sameNeedsYouRows(shown, settled)) {
    setShown([...settled])
  }
  useEffect(() => {
    if (focusUid) {
      list.current
        ?.querySelector(`[data-my-orca-needs-you-item="${CSS.escape(focusUid)}"]`)
        ?.scrollIntoView({ block: 'nearest' })
    }
  }, [focusUid])
  const listed = settled.map((row) => row.item)
  const searchLabel = t('myOrca.needsYou.search', 'Search items that need you')
  const note = (): React.ReactNode => {
    if (settled.length > 0) {
      return null
    }
    if (read.state === 'failed') {
      return <BotItemsReadFailed onRetry={read.retry} />
    }
    if (read.state === 'loading') {
      return <BotItemsLoading />
    }
    if (rows.length === 0) {
      return (
        <p role="status" className="px-6 py-10 text-center text-xs text-muted-foreground">
          {t('myOrca.needsYou.empty', 'No items need you.')}
        </p>
      )
    }
    return (
      <div
        role="status"
        className="flex flex-col items-center gap-2 px-6 py-10 text-center text-xs text-muted-foreground"
      >
        <span className="max-w-full break-words">
          {comments.reading
            ? t('myOrca.needsYou.searching', 'Searching comments…')
            : t('myOrca.needsYou.noMatches', 'No items that need you match “{{query}}”.', {
                query: query.trim()
              })}
        </span>
        <Button variant="outline" size="xs" onClick={() => setQuery('')}>
          {t('myOrca.needsYou.clearSearch', 'Clear search')}
        </Button>
      </div>
    )
  }
  return (
    <div className="flex min-w-0 flex-col gap-2" data-my-orca-needs-you="">
      <div className="relative min-w-0">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          variant="sidebarSearch"
          density="compact"
          focusFeedback="border"
          inset="leadingIcon"
          adornment={query ? 'trailing' : 'none'}
          className="[&::-webkit-search-cancel-button]:hidden"
          value={query}
          aria-label={searchLabel}
          placeholder={searchLabel}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query ? (
          <Button
            type="button"
            variant="muted-field-icon"
            size="icon-xs"
            aria-label={t('myOrca.needsYou.clearSearch', 'Clear search')}
            className="absolute top-1/2 right-0.5 size-6 -translate-y-1/2"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setQuery('')}
          >
            <X className="size-3.5" />
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <Button
          variant="ghost"
          size="xs"
          data-my-orca-needs-you-sort={sort}
          title={t('myOrca.needsYou.sort', 'Change the order')}
          onClick={() => setSort(sort === 'recent' ? 'title' : 'recent')}
        >
          {sort === 'recent' ? <Clock /> : <ArrowDownAZ />}
          {sort === 'recent'
            ? t('myOrca.needsYou.recent', 'Most recent')
            : t('myOrca.needsYou.alphabetical', 'A to Z')}
        </Button>
        <span className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="xs"
            disabled={listed.length === 0}
            onClick={() => setCollapsed(withCollapsed(collapsed, listed, true))}
          >
            <ChevronsDownUp />
            {t('myOrca.needsYou.collapseAll', 'Collapse all')}
          </Button>
          <Button
            variant="ghost"
            size="xs"
            disabled={listed.length === 0}
            onClick={() => setCollapsed(withCollapsed(collapsed, listed, false))}
          >
            <ChevronsUpDown />
            {t('myOrca.needsYou.expandAll', 'Expand all')}
          </Button>
        </span>
      </div>
      {otherRequests > 0 ? (
        <Button variant="outline" size="xs" className="self-start" onClick={onShowAll}>
          {t('myOrca.needsYou.otherRequests', 'Other requests waiting for you: {{value0}}', {
            value0: otherRequests
          })}
        </Button>
      ) : null}
      <BotItemOfflineContext value={offline}>
        <div ref={list} role="list" className="flex min-w-0 flex-col gap-2" {...listProps}>
          {settled.map((row) => (
            <NeedsYouItem
              key={`${botRefKey(row.bot)}:${row.item.uid}`}
              row={row}
              now={now}
              named={named}
              collapsed={isCollapsed(collapsed, row.item)}
              onCollapse={(collapse) =>
                setCollapsed(withCollapsed(collapsed, [row.item], collapse))
              }
              onOpen={() => onOpen(row.item)}
              onAnswered={answered}
            />
          ))}
        </div>
      </BotItemOfflineContext>
      {note()}
    </div>
  )
}
