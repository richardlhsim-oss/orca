import { useLayoutEffect, useMemo, useRef } from 'react'
import { Check } from 'lucide-react'
import {
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator
} from '@/components/ui/context-menu'
import { useTranslate } from '@/i18n/use-translate'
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
  roomNames
}: {
  entry: OpenTabEntry
  source: OpenTabListSource
  roomNames: ReadonlyMap<string, string>
}): React.JSX.Element {
  const t = useTranslate()
  const name = useTabName(entry, source, roomNames)
  const unread = useTabUnread(entry)
  return (
    <ContextMenuItem
      data-my-orca-open-tab={entry.id}
      aria-current={entry.isCurrent ? 'true' : undefined}
      onSelect={() => source.open(entry)}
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
  )
}

/** Leads Home's menu with every open tab, by its full name. */
export function OpenTabMenuSection(): React.JSX.Element | null {
  const t = useTranslate()
  const source = useOpenTabListSource()
  const groups = useBotGroups()
  const list = useRef<HTMLDivElement>(null)
  const items = source?.items
  const roomNames = useMemo(
    () => (items && resolveRoomTabNames(items, groups)) ?? new Map<string, string>(),
    [items, groups]
  )
  useLayoutEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [])
  if (!source) {
    return null
  }
  return (
    <>
      <ContextMenuLabel>{t('myOrca.tabList.title', 'Open tabs')}</ContextMenuLabel>
      <div
        ref={list}
        data-my-orca-open-tabs=""
        className="scrollbar-sleek max-h-[45vh] max-w-96 overflow-y-auto"
      >
        {openTabList(source.items, source.rows, source.currentId).map((entry) => (
          <OpenTabMenuItem key={entry.id} entry={entry} source={source} roomNames={roomNames} />
        ))}
      </div>
      <ContextMenuSeparator />
    </>
  )
}
