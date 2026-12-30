import { useEffect, useRef, type RefObject } from 'react'

/** The row a room came back to, until the owner does something. The list knows only estimated places while
 *  rows are measured, so which rows push the view is decided by their order, not by their place. */
export function useGroupReturn(): RefObject<string | null> {
  const returnedTo = useRef<string | null>(null)
  useEffect(() => {
    const letGo = (): void => {
      returnedTo.current = null
    }
    const inputs = ['wheel', 'pointerdown', 'keydown', 'touchstart'] as const
    inputs.forEach((input) =>
      window.addEventListener(input, letGo, { capture: true, passive: true })
    )
    return () => inputs.forEach((input) => window.removeEventListener(input, letGo, true))
  }, [])
  return returnedTo
}
