import { saveStorageSoon } from '../storage/save-storage-soon'
import { isPlainRecord } from '#shared/validation/plain-record'
import type { ReadOrder, ReadRecord, UnreadMessage } from './read-position'

const PREFIX = 'my-orca.read:'
const KEPT_CHATS = 1000

type StoredRecord = ReadRecord & { savedAt: number }

function isReadOrder(value: unknown): value is ReadOrder {
  return (
    Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === 'number')
  )
}

function isUnreadMessage(value: unknown): value is UnreadMessage {
  return isPlainRecord(value) && typeof value.key === 'string' && isReadOrder(value.at)
}

function parse(raw: string | null): StoredRecord | null {
  let value: unknown
  try {
    value = raw === null ? null : JSON.parse(raw)
  } catch {
    return null
  }
  if (!isPlainRecord(value)) {
    return null
  }
  // My Orca 1 kept no list of unread messages.
  const { through, seen, savedAt, unread = [], unfinished } = value
  return isReadOrder(through) &&
    Array.isArray(seen) &&
    seen.every((key) => typeof key === 'string') &&
    Array.isArray(unread) &&
    unread.every(isUnreadMessage) &&
    typeof savedAt === 'number'
    ? {
        through,
        seen,
        unread,
        ...(Array.isArray(unfinished)
          ? { unfinished: unfinished.filter((key) => typeof key === 'string') }
          : {}),
        savedAt
      }
    : null
}

export function loadReadRecord(
  chatKey: string,
  storage: Storage = localStorage
): ReadRecord | null {
  const stored = parse(storage.getItem(PREFIX + chatKey))
  if (!stored) {
    return null
  }
  const { savedAt: _, ...record } = stored
  return record
}

export function saveReadRecord(
  chatKey: string,
  record: ReadRecord,
  storage: Storage = localStorage
): void {
  const isNew = storage.getItem(PREFIX + chatKey) === null
  try {
    storage.setItem(PREFIX + chatKey, JSON.stringify({ ...record, savedAt: Date.now() }))
  } catch {
    return
  }
  saveStorageSoon()
  if (isNew) {
    dropOldest(storage)
  }
}

/** What was read before the chat's history was replaced, as a rewind does: it starts a new journal. */
export function loadEarlierJournalRecord(
  chatKey: string,
  storage: Storage = localStorage
): ReadRecord | null {
  const chat = /^[^:]*:[^:]+:[^:]*:/.exec(chatKey)?.[0]
  if (!chat || chatKey.startsWith('group:')) {
    return null
  }
  const [latest] = recordKeys(storage)
    .filter((key) => key.startsWith(PREFIX + chat))
    .flatMap((key) => parse(storage.getItem(key)) ?? [])
    .toSorted((left, right) => right.savedAt - left.savedAt)
  return latest ?? null
}

/** Another window read or received something in this chat. */
export function onReadRecordChanged(chatKey: string, listener: () => void): () => void {
  const onStorage = (event: StorageEvent): void => {
    if (event.key === PREFIX + chatKey) {
      listener()
    }
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

function recordKeys(storage: Storage): string[] {
  return Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter(
    (key): key is string => key?.startsWith(PREFIX) === true
  )
}

function dropOldest(storage: Storage): void {
  const keys = recordKeys(storage)
  if (keys.length <= KEPT_CHATS) {
    return
  }
  const oldestFirst = keys
    .map((key) => ({ key, savedAt: parse(storage.getItem(key))?.savedAt ?? 0 }))
    .sort((left, right) => left.savedAt - right.savedAt)
  for (const { key } of oldestFirst.slice(0, keys.length - KEPT_CHATS)) {
    storage.removeItem(key)
  }
}
