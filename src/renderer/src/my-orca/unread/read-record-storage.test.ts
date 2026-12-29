import { describe, expect, it } from 'vitest'
import { loadReadRecord, saveReadRecord } from './read-record-storage'

function memoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() {
      return values.size
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value)
  }
}

describe('read record storage', () => {
  it('keeps each chat’s own position across a restart', () => {
    const storage = memoryStorage()
    saveReadRecord('chat-a', { through: [7, 2], seen: ['x'] }, storage)
    saveReadRecord('chat-b', { through: [1, 0], seen: [] }, storage)
    expect(loadReadRecord('chat-a', storage)).toEqual({ through: [7, 2], seen: ['x'] })
    expect(loadReadRecord('chat-b', storage)).toEqual({ through: [1, 0], seen: [] })
    expect(loadReadRecord('chat-c', storage)).toBeNull()
  })

  it('treats a damaged record as none', () => {
    const storage = memoryStorage()
    storage.setItem('my-orca.read:chat-a', '{"through":[1]')
    storage.setItem('my-orca.read:chat-b', '{"through":["1",0],"seen":[],"savedAt":1}')
    expect(loadReadRecord('chat-a', storage)).toBeNull()
    expect(loadReadRecord('chat-b', storage)).toBeNull()
  })
})
