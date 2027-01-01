import { useSyncExternalStore } from 'react'
import { isPlainRecord } from '#shared/validation/plain-record'
import { isSecondaryAppWindow } from '@/lib/workspace/ownership/window-ownership-identity'
import { saveStorageSoon } from '../storage/save-storage-soon'

/** A row the owner put away. Only the left list leaves it out: the bot or chat itself is untouched. */
export type Archived = {
  /** The bot's or group's row key; a chat's is its bot's with its own behind it. */
  key: string
  name: string
  /** Set for a chat. */
  botKey?: string
}

const KEY = 'my-orca.archived.v1'
const listeners = new Set<() => void>()
const NONE: readonly Archived[] = []
let archived: readonly Archived[] | null = null

function isArchivedRow(value: unknown): value is Archived {
  return (
    isPlainRecord(value) &&
    typeof value.key === 'string' &&
    typeof value.name === 'string' &&
    (value.botKey === undefined || typeof value.botKey === 'string')
  )
}

function load(): readonly Archived[] {
  try {
    const rows: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(rows) ? rows.filter(isArchivedRow) : NONE
  } catch {
    return NONE
  }
}

/** A window of its own for a bot or tab shows that one whatever the left list leaves out. */
export const canArchive = (): boolean => !isSecondaryAppWindow()

export function readArchived(): readonly Archived[] {
  archived ??= canArchive() ? load() : NONE
  return archived
}

function write(next: readonly Archived[]): void {
  archived = next
  localStorage.setItem(KEY, JSON.stringify(next))
  saveStorageSoon()
  listeners.forEach((listener) => listener())
}

export function archive(row: Archived): void {
  write([row, ...readArchived().filter(({ key }) => key !== row.key)])
}

export function restore(key: string): void {
  write(readArchived().filter((row) => row.key !== key))
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function useArchived(): readonly Archived[] {
  return useSyncExternalStore(subscribe, readArchived)
}

/** Home keeps one key: a fresh start gives it another chat id. */
export function chatArchiveKey(
  botKey: string,
  { chatId, origin }: { chatId: string; origin: string }
): string {
  return `${botKey}#${origin === 'home' ? 'home' : chatId}`
}
