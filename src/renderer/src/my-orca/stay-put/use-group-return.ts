import { useEffect, useLayoutEffect, type RefObject } from 'react'

/** The row a room came back to and how far the view had gone into it. */
export type GroupReturn = { row: string; offsetInRow: number }

/** Keeps a room at the row it came back to until the owner does something. While rows are measured the
 *  room can be too short to scroll that far, so what the browser cut off is made up after each redraw. */
export function useGroupReturn(
  returnedTo: RefObject<GroupReturn | null>,
  scrollRef: RefObject<HTMLElement | null>,
  startOf: (row: string) => number | undefined,
  markScroll: (offset: number) => void
): void {
  useLayoutEffect(() => {
    const scroller = scrollRef.current
    const start = returnedTo.current && startOf(returnedTo.current.row)
    if (!scroller || !returnedTo.current || typeof start !== 'number') {
      return
    }
    const wanted = start + returnedTo.current.offsetInRow
    if (Math.abs(scroller.scrollTop - wanted) > 0.5) {
      scroller.scrollTop = wanted
      markScroll(scroller.scrollTop)
    }
  })
  useEffect(() => {
    const letGo = (): void => {
      returnedTo.current = null
    }
    const inputs = ['wheel', 'pointerdown', 'keydown', 'touchstart'] as const
    inputs.forEach((input) =>
      window.addEventListener(input, letGo, { capture: true, passive: true })
    )
    return () => inputs.forEach((input) => window.removeEventListener(input, letGo, true))
  }, [returnedTo])
}
