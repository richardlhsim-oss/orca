/** A row the owner right-clicked in, by its id. `isWhole`: the row itself, not one message of a fold. */
export type ClickedRow = { id: string; isWhole: boolean }
/** The command behind "Mark as read up to here"; null when nothing up to there is unread, undefined
 *  for a row the chat does not know. */
export type ReadUpTo = (row: ClickedRow) => (() => void) | null | undefined

const chats = new Map<HTMLElement, ReadUpTo>()

export function offerReadUpTo(scroller: HTMLElement, readUpTo: ReadUpTo): () => void {
  chats.set(scroller, readUpTo)
  return () => void (chats.get(scroller) === readUpTo && chats.delete(scroller))
}

/** Undefined where unread messages are not tracked. The menu is drawn outside the chat it acts on, so the
 *  chat is found from the click. Rows nest: a room's reply holds rows that only the bot's own chat knows. */
export function readUpToAt(element: Element): (() => void) | null | undefined {
  const rows: ClickedRow[] = []
  for (let at: Element | null = element; at; at = at.parentElement) {
    const readUpTo = at instanceof HTMLElement ? chats.get(at) : undefined
    if (readUpTo) {
      const known = rows.map(readUpTo).find((command) => command !== undefined)
      return rows.length > 0 ? (known ?? null) : undefined
    }
    const member = at.getAttribute('data-native-chat-bot-fold-member')
    const id = member ?? at.getAttribute('data-native-chat-message-id')
    if (id) {
      rows.push({ id, isWhole: member === null })
    }
  }
  return undefined
}
