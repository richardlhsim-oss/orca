import { useCallback, useEffect, useRef, useState } from 'react'

const NOTE_MS = 2500
/** Past this, a message that never showed up is the composer's to explain. */
const ARRIVES_WITHIN_MS = 15_000

function isInView(scroller: HTMLElement, row: Element | null): boolean {
  const box = row?.getBoundingClientRect()
  const view = scroller.getBoundingClientRect()
  return box !== undefined && box.top < view.bottom - 8 && box.bottom > view.top + 8
}

/** The view no longer goes to a message just sent, so one that lands out of sight gets a short note. */
export function useSentNote({
  scrollRef,
  sentKeys,
  rowOf
}: {
  scrollRef: React.RefObject<HTMLElement | null>
  /** The owner's own delivered messages. */
  sentKeys: readonly string[]
  rowOf: (key: string) => Element | null
}): { isShown: boolean; onSend: () => void } {
  const [isShown, setShown] = useState(false)
  const waiting = useRef<{ before: ReadonlySet<string>; until: number } | null>(null)
  const onSend = useCallback(() => {
    waiting.current = { before: new Set(sentKeys), until: Date.now() + ARRIVES_WITHIN_MS }
  }, [sentKeys])
  useEffect(() => {
    const sent = waiting.current
    const scroller = scrollRef.current
    const key = sent && sentKeys.findLast((sentKey) => !sent.before.has(sentKey))
    if (!sent || !scroller || !key) {
      return
    }
    waiting.current = null
    if (Date.now() < sent.until && !isInView(scroller, rowOf(key))) {
      setShown(true)
    }
  }, [rowOf, scrollRef, sentKeys])
  useEffect(() => {
    if (!isShown) {
      return
    }
    const timer = window.setTimeout(() => setShown(false), NOTE_MS)
    return () => window.clearTimeout(timer)
  }, [isShown])
  return { isShown, onSend }
}
