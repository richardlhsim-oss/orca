/** The command behind "Mark as read up to here", found from where the owner right-clicked: the menu is
 *  drawn outside the chat it acts on. */
export type ReadUpTo = (messageId: string) => (() => void) | null

const chats = new Map<HTMLElement, ReadUpTo>()

export function offerReadUpTo(scroller: HTMLElement, readUpTo: ReadUpTo): () => void {
  chats.set(scroller, readUpTo)
  return () => void (chats.get(scroller) === readUpTo && chats.delete(scroller))
}

/** Undefined where unread messages are not tracked; null when nothing up to this message is unread. */
export function readUpToAt(element: Element, messageId: string): (() => void) | null | undefined {
  for (let at: Element | null = element; at; at = at.parentElement) {
    const readUpTo = at instanceof HTMLElement ? chats.get(at) : undefined
    if (readUpTo) {
      return readUpTo(messageId)
    }
  }
  return undefined
}
