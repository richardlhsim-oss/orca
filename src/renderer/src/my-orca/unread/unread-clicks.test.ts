// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { NativeChatTranscriptSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import { useTranscriptUnread } from './use-transcript-unread'

const focus = vi.hoisted(() => ({ isActive: true }))
vi.mock('@/lib/window-activity/use-window-active', () => ({
  useWindowActive: () => focus.isActive
}))

const VIEW = 600

type Row = {
  id: string
  height: number
  role: 'user' | 'assistant'
  endsResponse?: boolean
  /** Its turn is still running. */
  working?: boolean
}

/** Each turn: the owner's message, a progress line, then the reply. */
const REPLY_HEIGHTS = [60, 1500, 80, 60, 700, 90, 60, 1100]
const ROWS: Row[] = REPLY_HEIGHTS.flatMap((height, turn): Row[] => [
  { id: `ask-${turn}`, height: 40, role: 'user' },
  { id: `progress-${turn}`, height: 30, role: 'assistant', endsResponse: false },
  { id: `reply-${turn}`, height, role: 'assistant', endsResponse: true }
])

function slotsOf(rows: readonly Row[]): NativeChatTranscriptSlot[] {
  return rows.map(({ id, role, endsResponse, working = false }) => {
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
      activeTurnIsWorking: working,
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

function openChat(
  rows: readonly Row[] = ROWS,
  hasOlder = false,
  folded?: NativeChatMessage,
  chatKey = 'chat'
) {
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
    chatKey,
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
    becomes: (next: readonly Row[]) => {
      const nextSlots = slotsOf(next)
      view.rerender({ ...options, slots: nextSlots, conversation: messagesOf(nextSlots) })
      wait(50)
    },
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
    appMovesTo: (top: number, ms: number) => {
      act(() => scrollTo(top))
      wait(ms)
    },
    focuses: (isActive: boolean, ms: number) => {
      focus.isActive = isActive
      view.rerender(options)
      wait(ms)
    },
    ownerScrollsTo: (top: number, ms: number) => {
      act(() => {
        view.result.current.ownerMoved()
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
  focus.isActive = true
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

it('keeps the count through messages passing by, a restart and unloaded messages', () => {
  const chat = openChat()
  for (const id of ['ask-2', 'ask-3', 'ask-5', 'ask-6']) {
    chat.appMovesTo(startOf(id), 300)
  }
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

it('reads a reply that came on screen without a scroll by the owner', () => {
  const chat = openChat(ROWS.slice(0, -3))
  chat.appMovesTo(startOf('ask-7') - VIEW, 900)
  const before = chat.keys()
  chat.appMovesTo(startOf('ask-7') - VIEW + 20, 200)
  expect(before).toContain('reply-6')
  expect(chat.keys()).toEqual(['reply-0', 'reply-1', 'reply-2', 'reply-3'])
})

it('reads a reply once the last line of its text can be read, though its time is in the fade', () => {
  const chat = openChat()
  const row = document.querySelector('[data-native-chat-row-key="reply-0"]')
  const scroller = document.querySelector<HTMLElement>('div:has(> [data-native-chat-window])')
  scroller?.style.setProperty('--native-chat-dock-fade', '32px')
  // The text, a gap of 14 px, then the line of time and buttons.
  const part = (fromEnd: number, height: number): HTMLElement => {
    const element = document.createElement('div')
    element.getBoundingClientRect = () =>
      new DOMRect(0, (row?.getBoundingClientRect().bottom ?? 0) - fromEnd, 700, height)
    return element
  }
  const controls = part(20, 20)
  controls.setAttribute('data-native-chat-reply-actions', '')
  row?.append(part(60, 26), controls)
  const end = startOf('reply-0') + 60 - VIEW
  chat.ownerScrollsTo(end - 25, 1100)
  expect(chat.keys()).toEqual(ALL)
  chat.ownerScrollsTo(end + 3, 1100)
  expect(chat.keys()).toEqual(ALL.slice(1))
  chat.close()
})

it('reads nothing while the window is not focused, and starts counting again after', () => {
  const chat = openChat()
  chat.appMovesTo(startOf('ask-3'), 800)
  chat.focuses(false, 5000)
  expect(chat.keys()).toEqual(ALL)
  chat.focuses(true, 800)
  expect(chat.keys()).toEqual(ALL)
  chat.focuses(true, 400)
  expect(chat.keys()).toEqual(ALL.filter((id) => id !== 'reply-3'))
})

it('reads nothing behind a page that lies over the chat, and reads it once that has gone', () => {
  const chat = openChat()
  const page = document.createElement('div')
  let top: Element | null = page
  const at = vi.spyOn(document, 'elementFromPoint').mockImplementation(() => top)
  chat.appMovesTo(startOf('ask-3'), 5000)
  expect(chat.keys()).toEqual(ALL)
  top = null
  chat.appMovesTo(startOf('ask-3'), 1200)
  expect(chat.keys()).toEqual(ALL.filter((id) => id !== 'reply-3'))
  at.mockRestore()
})

it('leaves the others on screen unread after a click until the owner moves', () => {
  const chat = openChat()
  chat.click()
  chat.click()
  chat.click()
  const left = ALL.slice(3)
  expect(chat.keys()).toEqual(left)
  chat.ownerScrollsTo(startOf('reply-2'), 1200)
  expect(chat.keys()).toEqual(left.filter((id) => id !== 'reply-3'))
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

it('keeps a reply read that was read while its turn was still running', () => {
  const upTo = (count: number, working: boolean): Row[] =>
    ROWS.slice(0, count).map((row, index) => (index > 3 ? { ...row, working } : row))
  const chat = openChat(upTo(10, true))
  expect(chat.keys()).toEqual(['reply-0'])
  chat.ownerScrollsTo(startOf('ask-2'), 1200)
  chat.becomes(upTo(10, false))
  expect(chat.keys()).toEqual(['reply-0', 'reply-1'])
})

it('keeps what was read after a /clear when the tab opens again', () => {
  const key = (clears: number): string => `claude:session::journal:${clears}`
  localStorage.setItem(
    `my-orca.read:${key(0)}`,
    JSON.stringify({ through: [10, 0], seen: [], savedAt: 1 })
  )
  const cleared = openChat(ROWS, false, undefined, key(1))
  cleared.click()
  cleared.close()
  expect(openChat(ROWS, false, undefined, key(0)).keys()).toEqual(ALL.slice(1))
})

it('keeps what was read when a rewind starts a new journal', () => {
  const before = openChat(ROWS, false, undefined, 'claude:session::journal:0')
  expect(before.keys()).toEqual(['reply-7'])
  before.click()
  before.close()
  expect(openChat(ROWS, false, undefined, 'claude:session::context-v1:b2:0').keys()).toEqual([])
})

it('does not count a reply that closing the app cut off after it was watched, unless more came', () => {
  const size = 'reply-7'.length
  const startAgain = (seen: number): unknown[] => {
    localStorage.setItem(
      'my-orca.watched:chat',
      JSON.stringify({ key: 'reply-7', size: seen, recent: 0, run: 1 })
    )
    const chat = openChat()
    const keys = chat.keys()
    chat.close()
    return keys
  }
  expect(startAgain(size - 1)).toEqual(ALL)
  expect(startAgain(size)).toEqual(ALL.slice(0, -1))
})
