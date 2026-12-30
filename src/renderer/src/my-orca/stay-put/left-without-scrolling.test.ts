// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { createElement, useRef } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useNativeChatReadingPosition } from '@/components/native-chat/viewport/navigation/use-native-chat-reading-position'
import { NativeChatViewTabContext } from '@/components/native-chat/pane/ownership/native-chat-view-memory'
import { useAppStore } from '@/store'
import { announceLeftEnd } from './left-end'

const initialStore = useAppStore.getState()
const reader = { atEnd: true }
const jumpTo = vi.fn()

/** One slot shows either chat; its second row is `read` px above the top of the view. */
function Rows({ chat, read }: { chat: string; read: number }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  useNativeChatReadingPosition({
    positionKey: chat,
    isVisible: true,
    ready: true,
    scrollRef,
    readerAtEnd: () => reader.atEnd,
    messageIdAt: (index) => `${chat}-${index}`,
    waitingMessageIdAt: () => null,
    jumpTo,
    onGiveUp: () => {}
  })
  return createElement(
    'div',
    { ref: scrollRef, 'data-testid': 'view' },
    createElement(
      'div',
      { 'data-native-chat-window': '' },
      createElement('div', { 'data-index': 0, 'data-top': -read - 100, 'data-height': 100 }),
      createElement('div', { 'data-index': 1, 'data-top': -read, 'data-height': 900 })
    )
  )
}

const show = (chat: string, read: number) =>
  createElement(
    NativeChatViewTabContext,
    { value: { tabId: chat, worktreeId: 'w' } },
    createElement(Rows, { chat, read })
  )

beforeEach(() => {
  // Read from the page, as in a browser: the next chat's rows are in place before the last one is wound up.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement
  ) {
    return new DOMRect(0, Number(this.dataset.top ?? 0), 700, Number(this.dataset.height ?? 600))
  })
  reader.atEnd = true
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: view memory reads only the open tabs' ids.
  useAppStore.setState({
    unifiedTabsByWorktree: { w: [{ id: 'owner' }, { id: 'home' }] }
  } as unknown as Partial<typeof initialStore>)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useAppStore.setState(initialStore, true)
})

it('comes back to its own line when a chat was opened and left without scrolling', async () => {
  const { rerender, getByTestId } = render(show('owner', 400))
  // The chat has settled at its end and stays there from now on; nothing scrolls.
  reader.atEnd = false
  announceLeftEnd(getByTestId('view'))
  await act(() => new Promise<void>((drawn) => requestAnimationFrame(() => drawn())))

  rerender(show('home', 25))
  rerender(show('owner', 400))

  expect(jumpTo.mock.calls.at(-1)?.[0]).toEqual({ messageId: 'owner-1', offset: 400 })
})
