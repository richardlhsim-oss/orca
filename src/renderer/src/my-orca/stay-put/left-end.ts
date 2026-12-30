/** The reader is no longer at the end, though nothing scrolled: their place has to be noted now. */
export const LEFT_END_EVENT = 'my-orca-left-end'

export function announceLeftEnd(scroller: HTMLElement | null): void {
  scroller?.dispatchEvent(new Event(LEFT_END_EVENT))
}
