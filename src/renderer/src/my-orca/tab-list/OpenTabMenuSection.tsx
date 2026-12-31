import { useLayoutEffect, useMemo } from 'react'
import { Check } from 'lucide-react'
import {
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator
} from '@/components/ui/context-menu'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import {
  useLiveTabLabel,
  useLiveTerminalTabTitle
} from '@/store/keyed-subscriptions/use-keyed-store-hooks'
import { useBotGroups } from '@/lib/bot-group-list'
import { botGroupRoomSessions } from '@/lib/bot-group-room-sessions'
import { readStructuredChatTabSavedName } from '@/runtime/native-chat/naming/structured-chat-tab-name'
import { getClientHostedBrowserRowLabel } from '@/components/tab-bar/browser-tabs/client-hosted-browser-row-label'
import { resolveRoomTabNames, tabItemLabel } from '@/components/tab-bar/model/tab-bar-item-label'
import type { TabBarItem } from '@/components/tab-bar/model/tab-bar-item-model'
import { terminalTabHasUnreadActivity } from '@/components/tab-bar/terminal-tabs/terminal-tab-activity-status'
import { chatPaneAddressTabId } from '#shared/agent-session/view/chat-pane-address'
import { openTabList, type OpenTabEntry } from './open-tab-list'
import { useOpenTabListSource, type OpenTabListSource } from './open-tab-list-context'
import { useTabSearch } from './use-tab-search'

function useTabUnread(entry: OpenTabEntry): boolean {
  const item = entry.kind === 'tab' ? entry.item : null
  return useAppStoreFields(['unreadTerminalTabs', 'unreadAgentCompletionPanes'], (state) => {
    if (!item) {
      return false
    }
    const { unreadTerminalTabs, unreadAgentCompletionPanes } = state
    const isUnread = (terminalTabId: string, completionTabId?: string): boolean =>
      terminalTabHasUnreadActivity({
        terminalTabId,
        completionTabId,
        unreadTerminalTabs,
        unreadAgentCompletionPanes
      })
    if (item.type === 'room') {
      return botGroupRoomSessions(item.data.entityId).some((session) => isUnread(session.id))
    }
    if (item.type === 'agent-session') {
      return isUnread(item.id, chatPaneAddressTabId(item.data.entityId))
    }
    return item.type === 'terminal' && isUnread(item.id)
  })
}

function withLiveTitle(item: TabBarItem, label: string, terminalTitle: string): TabBarItem {
  if (item.type === 'terminal') {
    return { ...item, data: { ...item.data, title: terminalTitle } }
  }
  if (item.type === 'agent-session') {
    return { ...item, data: { ...item.data, label } }
  }
  if (item.type === 'room' || item.type === 'simulator') {
    return { ...item, data: { ...item.data, label } }
  }
  return item
}

function savedChatName(tab: Extract<TabBarItem, { type: 'agent-session' }>['data']): string | null {
  return readStructuredChatTabSavedName(tab, useAppStore.getState())
}

function useTabName(
  entry: OpenTabEntry,
  source: OpenTabListSource,
  roomNames: ReadonlyMap<string, string>
): string {
  const t = useTranslate()
  const item = entry.kind === 'tab' ? entry.item : null
  const hasLiveLabel =
    item?.type === 'agent-session' || item?.type === 'room' || item?.type === 'simulator'
  const label = useLiveTabLabel(
    hasLiveLabel ? item.unifiedTabId : null,
    hasLiveLabel ? item.data.label : ''
  )
  const terminalTitle = useLiveTerminalTabTitle(
    item?.type === 'terminal' ? item.id : null,
    item?.type === 'terminal' ? item.data.title : ''
  )
  if (entry.kind === 'hosted-page') {
    return getClientHostedBrowserRowLabel(entry.row, t)
  }
  if (entry.id === source.homeId) {
    return t('bots.tabs.homeTitle', 'Home')
  }
  const savedName =
    entry.item.type === 'agent-session'
      ? savedChatName(entry.item.data)
      : entry.item.type === 'room'
        ? (roomNames.get(entry.id) ?? null)
        : null
  return tabItemLabel(
    withLiveTitle(entry.item, label, terminalTitle),
    source.generatedTitles,
    savedName,
    t,
    source.terminalTitles.get(entry.id)
  )
}

function OpenTabMenuItem({
  entry,
  source,
  roomNames,
  isShown,
  isHighlighted,
  onName,
  onPoint
}: {
  entry: OpenTabEntry
  source: OpenTabListSource
  roomNames: ReadonlyMap<string, string>
  isShown: boolean
  isHighlighted: boolean
  onName: (id: string, name: string) => void
  onPoint: (id: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const name = useTabName(entry, source, roomNames)
  const unread = useTabUnread(entry)
  const { id } = entry
  useLayoutEffect(() => onName(id, name), [id, name, onName])
  if (!isShown) {
    return null
  }
  return (
    <div className={cn('rounded-sm', isHighlighted && 'bg-accent text-accent-foreground')}>
      <ContextMenuItem
        id={optionId(id)}
        data-my-orca-open-tab={id}
        data-my-orca-highlighted={isHighlighted ? '' : undefined}
        aria-current={entry.isCurrent ? 'true' : undefined}
        onSelect={() => source.open(entry)}
        // The search box keeps the keyboard, so a row is only highlighted.
        onPointerMove={(event) => {
          event.preventDefault()
          if (!isHighlighted) {
            onPoint(id)
          }
        }}
        onPointerLeave={(event) => event.preventDefault()}
        onFocus={() => onPoint(id)}
        className="whitespace-normal"
      >
        <Check
          aria-hidden
          className={entry.isCurrent ? 'size-3.5 shrink-0' : 'invisible size-3.5 shrink-0'}
        />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name}</span>
        {unread ? (
          <span
            role="img"
            aria-label={t('myOrca.tabList.unread', 'Unread')}
            className="size-2 shrink-0 rounded-full bg-chat-unread"
          />
        ) : null}
      </ContextMenuItem>
    </div>
  )
}

const LIST_ID = 'my-orca-open-tabs'
const optionId = (id: string): string => `${LIST_ID}-${id}`

/** Leads Home's menu with every open tab, by its full name, and a search over them. */
export function OpenTabMenuSection(): React.JSX.Element | null {
  const source = useOpenTabListSource()
  return source && <OpenTabs source={source} />
}

function OpenTabs({ source }: { source: OpenTabListSource }): React.JSX.Element {
  const t = useTranslate()
  const groups = useBotGroups()
  const { items, rows, currentId } = source
  const roomNames = useMemo(
    () => resolveRoomTabNames(items, groups) ?? new Map<string, string>(),
    [items, groups]
  )
  const entries = useMemo(() => openTabList(items, rows, currentId), [items, rows, currentId])
  const { query, search, matches, highlighted, input, list, onName, onPoint } =
    useTabSearch(entries)
  const label = t('myOrca.tabList.search', 'Search open tabs')
  return (
    <>
      <ContextMenuLabel>{t('myOrca.tabList.title', 'Open tabs')}</ContextMenuLabel>
      <div className="px-1 pb-1">
        <Input
          ref={input}
          value={query}
          onChange={(event) => search(event.target.value)}
          role="combobox"
          aria-expanded
          aria-controls={LIST_ID}
          aria-activedescendant={highlighted === null ? undefined : optionId(highlighted)}
          aria-label={label}
          placeholder={label}
          spellCheck={false}
          density="compact"
        />
      </div>
      <div
        ref={list}
        id={LIST_ID}
        data-my-orca-open-tabs=""
        className="scrollbar-sleek max-h-[45vh] max-w-96 overflow-y-auto"
      >
        {entries.map((entry) => (
          <OpenTabMenuItem
            key={entry.id}
            entry={entry}
            source={source}
            roomNames={roomNames}
            isShown={matches.has(entry.id)}
            isHighlighted={entry.id === highlighted}
            onName={onName}
            onPoint={onPoint}
          />
        ))}
        {matches.size === 0 ? (
          <p role="status" className="px-2 py-1.5 text-xs text-muted-foreground">
            {t('myOrca.tabList.noMatches', 'No open tab has that name')}
          </p>
        ) : null}
      </div>
      <ContextMenuSeparator />
    </>
  )
}
