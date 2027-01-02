import { useEffect, useEffectEvent, useMemo, useState, type RefObject } from 'react'
import { createChatOpening, type ChatOpening } from './chat-opening'
import { createKeptPlace, type KeptPlace } from './kept-place'
import { createReaderHand, type ReaderHand } from './reader-hand'

/** The message box handles these itself, so the browser reports no typing for them. */
const EDITING_KEYS: ReadonlySet<string> = new Set(['Backspace', 'Delete', 'Enter'])

export type StayPut = { hand: ReaderHand; place: KeptPlace; opening: ChatOpening }

/** The owner's rule for every chat: the view moves by itself only while they asked for it. */
export function useStayPut({
  scrollRef,
  contentRef,
  isVisible,
  isLoaded,
  transcriptKey,
  stopFollowing
}: {
  scrollRef: RefObject<HTMLElement | null>
  contentRef: RefObject<HTMLElement | null>
  isVisible: boolean
  /** The newest messages are drawn, so the end being shown is the real one. */
  isLoaded: boolean
  transcriptKey: string | undefined
  stopFollowing: () => void
}): StayPut {
  const stop = useEffectEvent(stopFollowing)
  const [hand] = useState(createReaderHand)
  const [place] = useState(createKeptPlace)
  const [opening] = useState(createChatOpening)
  const active = isVisible && isLoaded
  const settle = useEffectEvent(() => {
    if (active) {
      opening.settle(() => stop())
    }
  })
  useEffect(() => {
    settle()
    return opening.pause
  }, [active, opening, transcriptKey])

  useEffect(() => {
    const scroller = scrollRef.current
    if (!isVisible || !scroller) {
      return
    }
    const pane = scroller.closest('[data-native-chat-root]') ?? document
    const onType = (): void => stop()
    const onKey = (event: Event): void => {
      if (
        event instanceof KeyboardEvent &&
        EDITING_KEYS.has(event.key) &&
        event.target instanceof HTMLElement &&
        event.target.isContentEditable
      ) {
        stop()
      }
    }
    const onSelect = (): void => {
      const selection = document.getSelection()
      if (selection && !selection.isCollapsed && scroller.contains(selection.anchorNode)) {
        stop()
      }
    }
    pane.addEventListener('beforeinput', onType, true)
    pane.addEventListener('keydown', onKey, true)
    pane.addEventListener('cut', onType, true)
    // A pasted or dropped picture makes the input box grow without any typing.
    pane.addEventListener('paste', onType, true)
    pane.addEventListener('drop', onType, true)
    document.addEventListener('selectionchange', onSelect)
    window.addEventListener('pointerup', hand.letGo)
    window.addEventListener('pointercancel', hand.letGo)
    // A minimized window draws nothing, so what arrived meanwhile would move the view on return.
    const onHide = (): void => {
      if (document.hidden && !opening.isOpen()) {
        stop()
      }
    }
    document.addEventListener('visibilitychange', onHide)
    const grown = new ResizeObserver(() => settle())
    if (contentRef.current) {
      grown.observe(contentRef.current)
    }
    return () => {
      pane.removeEventListener('beforeinput', onType, true)
      pane.removeEventListener('keydown', onKey, true)
      pane.removeEventListener('cut', onType, true)
      pane.removeEventListener('paste', onType, true)
      pane.removeEventListener('drop', onType, true)
      document.removeEventListener('selectionchange', onSelect)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pointerup', hand.letGo)
      window.removeEventListener('pointercancel', hand.letGo)
      grown.disconnect()
    }
  }, [contentRef, hand, isVisible, opening, scrollRef])

  return useMemo(() => ({ hand, place, opening }), [hand, opening, place])
}
