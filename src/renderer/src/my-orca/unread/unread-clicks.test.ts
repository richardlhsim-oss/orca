// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { NativeChatTranscriptSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import { useTranscriptUnread } from './use-transcript-unread'

vi.mock('@/lib/window-activity/use-window-active', () => ({ useWindowActive: () => true }))

const VIEW = 600

type Row = { id: string; height: number; role: 'user' | 'assistant'; endsResponse?: boolean }

/** Each turn: the owner's message, a progress line, then the reply. */
const REPLY_HEIGHTS = [60, 1500, 80, 60, 700, 90, 60, 1100]
const ROWS: Row[] = REPLY_HEIGHTS.flatMap((height, turn): Row[] => [
  { id: `ask-${turn}`, height: 40, role: 'user' },
  { id: `progress-${turn}`, height: 30, role: 'assistant', endsResponse: false },
  { id: `reply-${turn}`, height, role: 'assistant', endsResponse: true }
])

function slotsOf(rows: readonly Row[]): NativeChatTranscriptSlot[] {
  return rows.map(({ id, role, endsResponse }) => {
    const slot = {
      kind: 'message',
      message: {
        id,
        role,
        timestamp: null,
        source: 'transcript',
        blocks: [{ type: 'text', text: id }],
        journalPosition: { sequence: ROWS.findIndex((row) => row.id === id) + 10, index: 0 }
      },
      turnKey: 'turn',
      activeTurnIsWorking: false,
      drawsMessage: true,
      endsResponse
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fields the unread code reads.
    return slot as unknown as NativeChatTranscriptSlot
  })
}

/** The rows above, in a 600 px high view that can be scrolled. */
function drawChat(): { scroller: HTMLElement; scrollTo: (top: number) => void } {
  let scrollTop = 0
  const box = (top: number, height: number) => () => new DOMRect(0, top, 700, height)
  const scroller = document.createElement('div')
  scroller.getBoundingClientRect = box(0, VIEW)
  const list = document.createElement('div')
  list.setAttribute('data-native-chat-window', '')
  let start = 0
  ROWS.forEach(({ id, height }, index) => {
    const at = start
    const row = document.createElement('div')
    row.dataset.index = String(index)
    row.dataset.nativeChatRowKey = id
    row.getBoundingClientRect = () => box(at - scrollTop, height)()
    list.append(row)
    start += height
  })
  scroller.append(list)
  document.body.append(scroller)
  return {
    scroller,
    scrollTo: (top) => {
      scrollTop = top
      scroller.dispatchEvent(new Event('scroll'))
    }
  }
}

const startOf = (id: string): number =>
  ROWS.slice(
    0,
    ROWS.findIndex((row) => row.id === id)
  ).reduce((sum, row) => sum + row.height, 0)

const keyOf = (entry: unknown): unknown =>
  typeof entry === 'object' && entry !== null && 'key' in entry ? entry.key : entry

const messagesOf = (slots: readonly NativeChatTranscriptSlot[]): NativeChatMessage[] =>
  slots.flatMap((slot) => (slot.kind === 'message' ? [slot.message] : []))

function openChat(rows: readonly Row[] = ROWS, hasOlder = false, folded?: NativeChatMessage) {
  const { scroller, scrollTo } = drawChat()
  const scrollRef = { current: scroller }
  const slots = slotsOf(rows)
  const loadOlder = async (): Promise<boolean> => false
  const conversation = messagesOf(slots)
  if (folded) {
    conversation.splice(2, 0, folded)
  }
  const options = {
    slots,
    conversation,
    chatKey: 'chat',
    hasJournal: true,
    hasOlder,
    isShowing: true,
    scrollRef,
    loadOlder
  }
  const view = renderHook((props: typeof options) => useTranscriptUnread(props), {
    initialProps: options
  })
  const wait = (ms: number): void => act(() => void vi.advanceTimersByTime(ms))
  wait(50)
  const keys = (): unknown[] => view.result.current.unread.map(keyOf)
  return {
    keys,
    hook: () => view.result.current,
    /** As the button does: take the next one and bring its first line to the top. */
    click: () => {
      const id = String(keys()[0])
      act(() => {
        const hook: object = view.result.current
        if ('takeNext' in hook && typeof hook.takeNext === 'function') {
          hook.takeNext()
        }
        scrollTo(startOf(id))
      })
      wait(3000)
    },
    appMovesTo: (top: number) => {
      act(() => scrollTo(top))
      wait(3000)
    },
    ownerScrollsTo: (top: number, ms: number) => {
      act(() => {
        view.result.current.ownerScrolled()
        scrollTo(top)
      })
      wait(ms)
    },
    close: () => {
      view.unmount()
      scroller.remove()
    }
  }
}

const ALL = REPLY_HEIGHTS.map((_, turn) => `reply-${turn}`)

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      disconnect(): void {}
    }
  )
  // Read up to just before the first of these rows.
  localStorage.setItem(
    'my-orca.read:chat',
    JSON.stringify({ through: [10, 0], seen: [], savedAt: 1 })
  )
})
afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('counts replies only, and each click takes exactly one off, oldest first', () => {
  const chat = openChat()
  expect(chat.keys()).toEqual(ALL)
  for (let left = 7; left >= 0; left -= 1) {
    chat.click()
    expect(chat.keys()).toEqual(ALL.slice(8 - left))
  }
})

it('keeps the count through movement by the app, a restart and unloaded messages', () => {
  const chat = openChat()
  chat.appMovesTo(startOf('ask-2'))
  expect(chat.keys()).toEqual(ALL)
  chat.click()
  chat.close()
  const later = openChat(ROWS.slice(-6), true)
  expect(later.keys()).toEqual(ALL.slice(1))
  expect(later.hook().isCounting).toBe(false)
})

it('reads a message once its end has been on screen for a second after the owner scrolled', () => {
  const chat = openChat()
  chat.ownerScrollsTo(startOf('ask-3'), 900)
  expect(chat.keys()).toEqual(ALL)
  chat.ownerScrollsTo(startOf('ask-3'), 1200)
  expect(chat.keys()).toEqual(ALL.filter((id) => id !== 'reply-3'))
})

it('counts a reply the next message of the owner cut off, but not a progress line', () => {
  // One turn, as the journal keeps it: a line, its step, the owner, words, the owner, the reply.
  const turn: Row[] = [
    { id: 'ask-0', height: 40, role: 'user' },
    { id: 'progress-0', height: 30, role: 'assistant', endsResponse: false },
    { id: 'ask-1', height: 40, role: 'user' },
    { id: 'progress-1', height: 30, role: 'assistant', endsResponse: false },
    { id: 'ask-2', height: 40, role: 'user' },
    { id: 'reply-2', height: 80, role: 'assistant', endsResponse: true }
  ]
  const step: NativeChatMessage = {
    id: 'step',
    role: 'assistant',
    timestamp: null,
    source: 'transcript',
    blocks: [{ type: 'tool-call', name: 'Read', input: {} }]
  }
  expect(openChat(turn, false, step).keys()).toEqual(['progress-1', 'reply-2'])
})
