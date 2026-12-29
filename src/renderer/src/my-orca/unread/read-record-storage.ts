import { isPlainRecord } from '#shared/validation/plain-record'
import type { ReadRecord } from './read-position'

const PREFIX = 'my-orca.read:'
const KEPT_CHATS = 1000

type StoredRecord = { through: [number, number]; seen: string[]; savedAt: number }

function isStoredRecord(value: unknown): value is StoredRecord {
  if (!isPlainRecord(value)) {
    return false
  }
  const { through, seen, savedAt } = value
  return (
    Array.isArray(through) &&
    through.length === 2 &&
    through.every((part) => typeof part === 'number') &&
    Array.isArray(seen) &&
    seen.every((key) => typeof key === 'string') &&
    typeof savedAt === 'number'
  )
}

function parse(raw: string | null): StoredRecord | null {
  try {
    const value: unknown = raw === null ? null : JSON.parse(raw)
    return isStoredRecord(value) ? value : null
  } catch {
    return null
  }
}

export function loadReadRecord(
  chatKey: string,
  storage: Storage = localStorage
): ReadRecord | null {
  const stored = parse(storage.getItem(PREFIX + chatKey))
  return stored && { through: stored.through, seen: stored.seen }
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
