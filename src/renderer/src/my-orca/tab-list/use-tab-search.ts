import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import type { OpenTabEntry } from './open-tab-list'
import { highlightedTab, tabBeside, tabNameMatches } from './tab-search'

/** The search over the open tabs: typing always goes to it while its menu is open. */
export function useTabSearch(entries: readonly OpenTabEntry[]) {
  const [query, setQuery] = useState('')
  const [movedTo, setMovedTo] = useState<string | null>(null)
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map())
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  // Each row knows its own live name.
  const onName = useCallback((id: string, name: string) => {
    setNames((current) => (current.get(id) === name ? current : new Map(current).set(id, name)))
  }, [])
  const matches = entries
    .filter(({ id }) => tabNameMatches(names.get(id) ?? '', query))
    .map(({ id }) => id)
  const highlighted = highlightedTab(matches, movedTo)

  const search = (next: string): void => {
    setQuery(next)
    setMovedTo(null)
  }
  const onKey = (event: KeyboardEvent): void => {
    const box = input.current
    const menu = box?.closest('[role="menu"]')
    if (
      !box ||
      !(event.target instanceof Element) ||
      event.target.closest('[role="menu"]') !== menu ||
      isImeOwnedKeyboardEvent(event)
    ) {
      return
    }
    if (event.target !== box) {
      if (
        event.key.length === 1 &&
        event.key !== ' ' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        // Takes this very key, which the menu would otherwise jump to an entry with.
        box.focus()
        event.stopPropagation()
      }
      return
    }
    if (event.key === 'Escape') {
      if (query) {
        event.preventDefault()
        event.stopPropagation()
        search('')
      }
      return
    }
    if (event.key === 'Tab') {
      return
    }
    event.stopPropagation()
    if (event.key === 'Enter') {
      event.preventDefault()
      list.current?.querySelector<HTMLElement>('[data-my-orca-highlighted]')?.click()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = tabBeside(matches, highlighted, step)
      if (next !== null) {
        setMovedTo(next)
      } else if (step === 1) {
        firstEntryAfter(menu, list.current)?.focus()
      }
    }
  }
  const latestKey = useRef(onKey)
  useLayoutEffect(() => {
    latestKey.current = onKey
  })
  useEffect(() => {
    // The menu listens on the document as keys go down, so only the window hears them first.
    const listen = (event: KeyboardEvent): void => latestKey.current(event)
    window.addEventListener('keydown', listen, true)
    return () => window.removeEventListener('keydown', listen, true)
  }, [])
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true })
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [])
  useLayoutEffect(() => {
    if (movedTo !== null) {
      list.current
        ?.querySelector('[data-my-orca-highlighted]')
        ?.scrollIntoView({ block: 'nearest' })
    }
  }, [movedTo])
  const onPoint = useCallback((id: string) => {
    setMovedTo(id)
    input.current?.focus({ preventScroll: true })
  }, [])
  return { query, search, matches: new Set(matches), highlighted, input, list, onName, onPoint }
}

function firstEntryAfter(
  menu: Element | null | undefined,
  list: Element | null
): HTMLElement | undefined {
  const entries = menu?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([data-disabled])')
  return [...(entries ?? [])].find(
    (entry) =>
      list !== null &&
      !list.contains(entry) &&
      (list.compareDocumentPosition(entry) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  )
}
