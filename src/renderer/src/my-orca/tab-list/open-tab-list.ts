import type { TabBarItem } from '@/components/tab-bar/model/tab-bar-item-model'
import type { ClientHostedBrowserRow } from '#shared/browser/client-hosting/client-hosted-browser-rows'

export type OpenTabEntry = { id: string; isCurrent: boolean } & (
  | { kind: 'tab'; item: TabBarItem }
  | { kind: 'hosted-page'; row: ClientHostedBrowserRow }
)

/** Every open tab as the strip draws them left to right: Home, its tabs, then pages other devices host. */
export function openTabList(
  items: readonly TabBarItem[],
  rows: readonly ClientHostedBrowserRow[],
  currentId: string | null
): OpenTabEntry[] {
  return [
    ...items.map((item): OpenTabEntry => ({
      kind: 'tab',
      id: item.id,
      item,
      isCurrent: item.id === currentId
    })),
    ...rows.map((row): OpenTabEntry => ({
      kind: 'hosted-page',
      id: row.browserPageId,
      row,
      isCurrent: row.browserPageId === currentId
    }))
  ]
}
