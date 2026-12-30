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
  const { through, seen, savedAt, unread = [] } = value
  return isReadOrder(through) &&
    Array.isArray(seen) &&
    seen.every((key) => typeof key === 'string') &&
    Array.isArray(unread) &&
    unread.every(isUnreadMessage) &&
    typeof savedAt === 'number'
    ? { through, seen, unread, savedAt }
    : null
}

export function loadReadRecord(
  chatKey: string,
  storage: Storage = localStorage
): ReadRecord | null {
  const stored = parse(storage.getItem(PREFIX + chatKey))
  return stored && { through: stored.through, seen: stored.seen, unread: stored.unread }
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
  if (isNew) {
    dropOldest(storage)
  }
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

function dropOldest(storage: Storage): void {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter(
    (key): key is string => key?.startsWith(PREFIX) === true
  )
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
