import { useState } from 'react'
import type { CollapsedItems, NeedsYouSort } from './needs-you-list'

const SORT_KEY = 'my-orca.needs-you.sort'
const COLLAPSED_KEY = 'my-orca.needs-you.collapsed'

export function loadNeedsYouSort(storage: Storage = localStorage): NeedsYouSort {
  return storage.getItem(SORT_KEY) === 'title' ? 'title' : 'recent'
}

export function loadCollapsedItems(storage: Storage = localStorage): CollapsedItems {
  try {
    const stored: unknown = JSON.parse(storage.getItem(COLLAPSED_KEY) ?? '{}')
    return typeof stored === 'object' && stored !== null && !Array.isArray(stored)
      ? Object.fromEntries(
          Object.entries(stored).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string'
          )
        )
      : {}
  } catch {
    return {}
  }
}

export function saveNeedsYouSort(sort: NeedsYouSort, storage: Storage = localStorage): void {
  save(SORT_KEY, sort, storage)
}

export function saveCollapsedItems(
  collapsed: CollapsedItems,
  storage: Storage = localStorage
): void {
  save(COLLAPSED_KEY, JSON.stringify(collapsed), storage)
}

function save(key: string, value: string, storage: Storage): void {
  try {
    storage.setItem(key, value)
  } catch {
    // Storage is full: the choice still holds until the app closes.
  }
}

export function useNeedsYouPreferences() {
  const [sort, setSort] = useState(() => loadNeedsYouSort())
  const [collapsed, setCollapsed] = useState(() => loadCollapsedItems())
  return {
    sort,
    setSort: (next: NeedsYouSort): void => {
      setSort(next)
      saveNeedsYouSort(next)
    },
    collapsed,
    setCollapsed: (next: CollapsedItems): void => {
      setCollapsed(next)
      saveCollapsedItems(next)
    }
  }
}
