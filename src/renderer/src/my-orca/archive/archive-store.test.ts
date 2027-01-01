// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest'
import type * as ArchiveStore from './archive-store'

/** A fresh module is what a restarted app has: only what was saved. */
async function startApp(): Promise<typeof ArchiveStore> {
  vi.resetModules()
  return import('./archive-store')
}

beforeEach(() => localStorage.clear())

it('keeps what was archived through a restart, and brings back exactly the one asked for', async () => {
  const before = await startApp()
  const chat = before.chatArchiveKey('local/bot', { chatId: 'chat-1', origin: 'side' })
  before.archive({ key: 'local/bot', name: 'Bot' })
  before.archive({ key: chat, name: 'Chat', botKey: 'local/bot' })
  before.archive({ key: 'local/bot', name: 'Bot' })

  const after = await startApp()
  expect(after.readArchived().map(({ key }) => key)).toEqual(['local/bot', 'local/bot#chat-1'])
  after.restore('local/bot')
  expect((await startApp()).readArchived()).toEqual([
    { key: 'local/bot#chat-1', name: 'Chat', botKey: 'local/bot' }
  ])
})

it('starts with an empty archive when what was saved is damaged', async () => {
  localStorage.setItem('my-orca.archived.v1', '[{"key":1},')
  expect((await startApp()).readArchived()).toEqual([])
})
