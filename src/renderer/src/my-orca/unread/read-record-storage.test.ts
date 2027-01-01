// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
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
    saveReadRecord(
      'chat-a',
      { through: [7, 2], seen: ['x'], unread: [{ key: 'y', at: [5, 0] }] },
      storage
    )
    saveReadRecord('chat-b', { through: [1, 0], seen: [], unread: [] }, storage)
    expect(loadReadRecord('chat-a', storage)).toEqual({
      through: [7, 2],
      seen: ['x'],
      unread: [{ key: 'y', at: [5, 0] }]
    })
    expect(loadReadRecord('chat-b', storage)).toEqual({ through: [1, 0], seen: [], unread: [] })
    expect(loadReadRecord('chat-c', storage)).toBeNull()
  })

  it('reads a record My Orca 1 wrote', () => {
    const storage = memoryStorage()
    storage.setItem('my-orca.read:chat-a', '{"through":[4,0],"seen":["x"],"savedAt":1}')
    expect(loadReadRecord('chat-a', storage)).toEqual({ through: [4, 0], seen: ['x'], unread: [] })
  })

  it('treats a damaged record as none', () => {
    const storage = memoryStorage()
    storage.setItem('my-orca.read:chat-a', '{"through":[1]')
    storage.setItem('my-orca.read:chat-b', '{"through":["1",0],"seen":[],"savedAt":1}')
    expect(loadReadRecord('chat-a', storage)).toBeNull()
    expect(loadReadRecord('chat-b', storage)).toBeNull()
  })

  it('puts a read message on disk at once, so a killed app keeps it', async () => {
    const saveWebStorageNow = vi.fn(async () => {})
    vi.stubGlobal('api', { app: { saveWebStorageNow } })
    saveReadRecord('chat-a', { through: [7, 2], seen: [], unread: [] }, memoryStorage())
    await vi.waitFor(() => expect(saveWebStorageNow).toHaveBeenCalled())
    vi.unstubAllGlobals()
  })
})
