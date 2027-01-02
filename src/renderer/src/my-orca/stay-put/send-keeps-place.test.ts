// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { createElement, createRef, useMemo, useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  useNativeChatMessageListHandle,
  type NativeChatMessageListHandle
} from '@/components/native-chat/messages/actions/use-native-chat-reveal-latest'
import { useNativeChatTranscriptScroll } from '@/components/native-chat/viewport/scroll/use-native-chat-transcript-scroll'
import { useAppStore } from '@/store'

const VIEW = 600
const resized = new Set<() => void>()
const noop = (): void => {}

/** A chat 3000 px long whose content grows below, as a reply streams in. */
function openChat(startsAtUnread: number[] = []) {
  const page = { height: 3000, top: 0, chat: 'chat' }
  const scroller = document.createElement('div')
  const maxTop = (): number => Math.max(0, page.height - VIEW)
  Object.defineProperties(scroller, {
    clientHeight: { get: () => VIEW },
    scrollHeight: { get: () => page.height },
    scrollTop: {
      get: () => page.top,
      set: (value: number) => {
        page.top = Math.min(Math.max(0, value), maxTop())
      }
    }
  })
  const content = document.createElement('div')
  const ref = createRef<NativeChatMessageListHandle>()
  let scroll: ReturnType<typeof useNativeChatTranscriptScroll> | undefined
  let written: number | null = null
  const goTo = (offset: number): void => {
    scroller.scrollTop = offset
    written = scroller.scrollTop
  }

  function Chat(): null {
    const scrollRef = useRef(scroller)
    const contentRef = useRef(content)
    const options = {
      scrollRef,
      contentRef,
      itemCount: undefined,
      isWorking: false,
      showsTailRow: false,
      isVisible: true,
      alignToViewportTop: (row: HTMLElement, _edge?: unknown, inset = 0) =>
        goTo(page.top + row.getBoundingClientRect().top + inset),
      isAlignPending: () => false,
      scrollToEnd: () => goTo(page.height),
      restoreScrollOffset: goTo,
      consumeProgrammaticScroll: () => {
        const isOwn = written === page.top
        written = null
        return isOwn
      },
      reconcileReaderScroll: noop,
      transcriptKey: page.chat,
      unreadStarts: () => startsAtUnread.map((at) => ({ key: String(at), at }))
    }
    scroll = useNativeChatTranscriptScroll(options)
    const { readerAtEnd, scrollToBottom } = scroll
    const stay = 'stay' in scroll && typeof scroll.stay === 'function' ? scroll.stay : noop
    const navigation = useMemo(() => ({ beginNavigation: noop, revealItem: noop }), [])
    const handle = {
      readerAtEnd,
      navigation,
      scrollToBottom,
      onStay: noop,
      onSent: stay,
      revealFindMatch: noop,
      slots: []
    }
    useNativeChatMessageListHandle(ref, handle)
    return null
  }
  const { rerender } = render(createElement(Chat))
  const show = (chat: string): void => {
    page.chat = chat
    rerender(createElement(Chat))
  }
  const scrolled = (): void =>
    act(() => {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handler reads only nativeEvent.
      scroll?.onScroll({ nativeEvent: new Event('scroll') } as never)
    })
  return {
    top: () => page.top,
    /** `growsBy`: the reply gets longer before the browser reports the scroll. */
    wheelTo: (offset: number, growsBy = 0) => {
      const deltaY = offset - page.top
      act(() => {
        if (deltaY < 0) {
          scroll?.readerLeavesEnd()
        }
        scroll?.recordReaderScroll({ kind: 'wheel', deltaY, zoom: false })
        scroller.scrollTop = offset
        page.height += growsBy
      })
      scrolled()
    },
    send: () => act(() => ref.current?.revealLatest()),
    leave: () => show('other'),
    /** Back to where the owner was, `inset` px into a row; the rows are not measured yet. */
    comeBack: (row: number, inset: number) => {
      show('chat')
      const element = document.createElement('div')
      element.getBoundingClientRect = () => new DOMRect(0, row - page.top, 700, 1000)
      act(() => scroll?.scrollMessageToTop(element, 'start', inset))
    },
    /** The list moves itself while it measures its rows. */
    slipTo: (offset: number) => {
      page.height = offset + VIEW
      scroller.scrollTop = offset
    },
    grow: (by: number) => {
      page.height += by
      act(() => resized.forEach((notify) => notify()))
      scrolled()
    }
  }
}

describe('sending a message', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly notify: () => void) {}
        observe = (): void => void resized.add(this.notify)
        disconnect = (): void => void resized.delete(this.notify)
      }
    )
    // The owner's profile has the official app's "Scroll to latest when sending" switched on.
    useAppStore.setState({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only this setting is read.
      settings: { nativeChatScrollToLatestOnSend: true } as never
    })
  })
  afterEach(() => {
    cleanup()
    resized.clear()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it.each([
    ['at the very bottom', 2400],
    ['near the bottom', 2300],
    ['far up', 400]
  ])('keeps the line being read in place through the reply: %s', (_, place) => {
    const chat = openChat()
    chat.wheelTo(1000)
    chat.wheelTo(place)
    chat.send()
    expect(chat.top()).toBe(place)
    chat.grow(80)
    chat.grow(1500)
    expect(chat.top()).toBe(place)
  })

  it('follows again once the owner scrolls to the bottom, up to the start of an unread message', () => {
    const chat = openChat([3080])
    chat.wheelTo(1000)
    chat.send()
    chat.wheelTo(2400)
    chat.grow(200)
    expect(chat.top()).toBe(2600)
    chat.grow(2000)
    expect(chat.top()).toBe(3080)
    chat.grow(2000)
    expect(chat.top()).toBe(3080)
  })

  it('follows when the reply grew just as the owner reached the bottom', () => {
    const chat = openChat([3500])
    chat.wheelTo(1000)
    chat.send()
    chat.wheelTo(2390, 24)
    chat.grow(24)
    expect(chat.top()).toBe(2390)
    chat.wheelTo(2448, 24)
    expect(chat.top()).toBe(2472)
    chat.grow(2000)
    expect(chat.top()).toBe(3500)
    chat.grow(2000)
    expect(chat.top()).toBe(3500)
  })

  it('stops at that start even when the list slipped past it by itself', () => {
    const chat = openChat([3080])
    chat.wheelTo(1000)
    chat.wheelTo(2400)
    chat.grow(675)
    chat.slipTo(3083)
    chat.grow(2000)
    expect(chat.top()).toBe(3080)
  })

  it('comes back to the line that was left, whatever is unread and whatever arrived', () => {
    const unread = [500, 2000]
    const chat = openChat(unread)
    chat.wheelTo(1000)
    chat.wheelTo(2400)
    chat.leave()
    // Until its row is drawn again, where a message begins is only an estimate.
    unread[1] = 2450
    chat.comeBack(2000, 400)
    unread[1] = 2000
    chat.grow(0)
    expect(chat.top()).toBe(2400)
    unread.push(3080)
    chat.grow(2000)
    expect(chat.top()).toBe(2400)
  })

  it.each([
    ['the window is minimized', () => vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)],
    [
      'a page lies over the chat',
      () => vi.spyOn(document, 'elementFromPoint').mockReturnValue(document.createElement('div'))
    ]
  ])('stays on the line when a reply arrives while %s', (_, goAway) => {
    const chat = openChat()
    chat.wheelTo(1000)
    chat.wheelTo(2400)
    const away = goAway()
    chat.grow(900)
    away.mockRestore()
    chat.grow(900)
    expect(chat.top()).toBe(2400)
  })
})
