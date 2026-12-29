import { createContext, useContext, useMemo } from 'react'
import type { TabBarItem } from '@/components/tab-bar/model/tab-bar-item-model'
import type { TabBarItemActions } from '@/components/tab-bar/model/use-tab-bar-item-actions'
import {
  findTabStripSlot,
  revealTabStripSlot
} from '@/components/tab-bar/strip/tab-strip-slot-geometry'
import { selectClientHostedBrowserRow } from '@/runtime/browser/client-hosting/client-hosted-browser-row-state'
import { appStoreActions } from '@/store/actions'
import type { ClientHostedBrowserRow } from '#shared/browser/client-hosting/client-hosted-browser-rows'
import type { PlainShellDisambiguatedLabel } from '#shared/workspace-layout/tab-groups/tab-title-resolution'
import type { OpenTabEntry } from './open-tab-list'

export type OpenTabListSource = {
  items: readonly TabBarItem[]
  rows: readonly ClientHostedBrowserRow[]
  homeId: string | null
  currentId: string | null
  generatedTitles: boolean
  terminalTitles: ReadonlyMap<string, PlainShellDisambiguatedLabel>
  open: (entry: OpenTabEntry) => void
}

export const OpenTabListContext = createContext<OpenTabListSource | null>(null)

export function useOpenTabListSource(): OpenTabListSource | null {
  return useContext(OpenTabListContext)
}

function activateItem(item: TabBarItem, actions: TabBarItemActions): void {
  switch (item.type) {
    case 'terminal':
      return actions.activateTerminal(item.id)
    case 'browser':
      return actions.activateBrowserTab(item.id)
    case 'agent-session':
    case 'room':
      return actions.activateAgentSession(item.id)
    case 'editor':
    case 'simulator':
      return actions.activateFile(item.id)
  }
}

export function useOpenTabListValue({
  items,
  rows,
  homeId,
  currentId,
  generatedTitles,
  terminalTitles,
  actions,
  stripRef,
  worktreeId,
  groupId,
  groupActiveTabId
}: Omit<OpenTabListSource, 'open'> & {
  actions: TabBarItemActions
  stripRef: React.RefObject<HTMLElement | null>
  worktreeId: string
  groupId: string
  groupActiveTabId: string | null
}): OpenTabListSource {
  return useMemo(
    () => ({
      items,
      rows,
      homeId,
      currentId,
      generatedTitles,
      terminalTitles,
      open: (entry) => {
        if (entry.kind === 'tab') {
          activateItem(entry.item, actions)
        } else {
          appStoreActions.focusGroup(worktreeId, groupId)
          selectClientHostedBrowserRow({
            worktreeId,
            browserPageId: entry.id,
            groupId,
            groupActiveTabIdAtSelection: groupActiveTabId
          })
        }
        // The strip reveals a tab that becomes active; one already active can still be scrolled away.
        requestAnimationFrame(() => {
          const strip = stripRef.current
          const slot = strip && findTabStripSlot(strip, entry.id)
          if (slot) {
            revealTabStripSlot(strip, slot)
          }
        })
      }
    }),
    [
      items,
      rows,
      homeId,
      currentId,
      generatedTitles,
      terminalTitles,
      actions,
      stripRef,
      worktreeId,
      groupId,
      groupActiveTabId
    ]
  )
}
