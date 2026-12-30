import { useCallback, useSyncExternalStore } from 'react'
import type { ReadRecord } from './read-position'
import { loadReadRecord, onReadRecordChanged, saveReadRecord } from './read-record-storage'

const records = new Map<string, ReadRecord | null>()
const listeners = new Map<string, Set<() => void>>()

function announce(chatKey: string): void {
  for (const listener of listeners.get(chatKey) ?? []) {
    listener()
  }
}

export function readRecordOf(chatKey: string): ReadRecord | null {
  let record = records.get(chatKey)
  if (record === undefined) {
    record = loadReadRecord(chatKey)
    records.set(chatKey, record)
  }
  return record
}

export function writeReadRecord(chatKey: string, record: ReadRecord): void {
  if (records.get(chatKey) !== record) {
    records.set(chatKey, record)
    saveReadRecord(chatKey, record)
    announce(chatKey)
  }
}

/** One record per chat, however many views show it. */
export function useReadRecord(chatKey: string | null): ReadRecord | null {
  const subscribe = useCallback(
    (listener: () => void) => {
      if (chatKey === null) {
        return () => {}
      }
      const all = listeners.get(chatKey) ?? new Set()
      listeners.set(chatKey, all.add(listener))
      const stop = onReadRecordChanged(chatKey, () => {
        records.set(chatKey, loadReadRecord(chatKey))
        announce(chatKey)
      })
      return () => {
        stop()
        all.delete(listener)
        if (all.size === 0) {
          listeners.delete(chatKey)
          records.delete(chatKey)
        }
      }
    },
    [chatKey]
  )
  return useSyncExternalStore(subscribe, () => (chatKey === null ? null : readRecordOf(chatKey)))
}
