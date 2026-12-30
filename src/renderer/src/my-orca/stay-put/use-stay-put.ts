import { useEffect, useEffectEvent, useMemo, useState, type RefObject } from 'react'
import { createKeptPlace, type KeptPlace } from './kept-place'
import { createReaderHand, type ReaderHand } from './reader-hand'

/** A chat opens at its end and takes a moment to measure its rows. */
const OPENED_QUIET_MS = 400
const OPENED_LIMIT_MS = 1500
/** A pasted or dropped picture makes the input box grow without any typing. */
const OWNER_INPUTS = ['beforeinput', 'paste', 'drop']

export type StayPut = {
  hand: ReaderHand
  place: KeptPlace
  /** Until a chat just opened has settled, it stays at its end. */
  opening: { isOpen: () => boolean; done: () => void; reset: () => void }
}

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
  const [hand] = useState(() => createReaderHand())
  const [place] = useState(() =>
    createKeptPlace(
      () => scrollRef.current,
      () => contentRef.current
    )
  )
  const [timers] = useState(() => ({ open: true, quiet: 0, limit: 0 }))
  const active = isVisible && isLoaded

  const opening = useMemo(() => {
    const clear = (): void => {
      window.clearTimeout(timers.quiet)
      window.clearTimeout(timers.limit)
      timers.quiet = timers.limit = 0
    }
    return {
      clear,
      isOpen: () => timers.open,
      reset: () => {
        clear()
        timers.open = true
      },
      done: () => {
        clear()
        timers.open = false
      }
    }
  }, [timers])
  const finishOpening = useEffectEvent(() => {
    if (timers.open) {
      opening.done()
      stop()
    }
  })
  const settle = useEffectEvent(() => {
    if (!timers.open || !active) {
      return
    }
    window.clearTimeout(timers.quiet)
    timers.quiet = window.setTimeout(() => finishOpening(), OPENED_QUIET_MS)
    timers.limit ||= window.setTimeout(() => finishOpening(), OPENED_LIMIT_MS)
  })
  useEffect(() => {
    if (active) {
      settle()
    }
    return opening.clear
  }, [active, opening, transcriptKey])

  useEffect(() => {
    const scroller = scrollRef.current
    if (!isVisible || !scroller) {
      return
    }
    const pane = scroller.closest('[data-native-chat-root]') ?? document
    const onType = (): void => stop()
    const onSelect = (): void => {
      const selection = document.getSelection()
      if (selection && !selection.isCollapsed && scroller.contains(selection.anchorNode)) {
        stop()
      }
    }
    for (const input of OWNER_INPUTS) {
      pane.addEventListener(input, onType, true)
    }
    document.addEventListener('selectionchange', onSelect)
    window.addEventListener('pointerup', hand.letGo)
    window.addEventListener('pointercancel', hand.letGo)
    const grown = new ResizeObserver(() => settle())
    if (contentRef.current) {
      grown.observe(contentRef.current)
    }
    return () => {
      for (const input of OWNER_INPUTS) {
        pane.removeEventListener(input, onType, true)
      }
      document.removeEventListener('selectionchange', onSelect)
      window.removeEventListener('pointerup', hand.letGo)
      window.removeEventListener('pointercancel', hand.letGo)
      grown.disconnect()
    }
  }, [contentRef, hand, isVisible, scrollRef])

  return useMemo(() => ({ hand, place, opening }), [hand, opening, place])
}
