import { hasMeasurableViewport } from '@/components/native-chat/viewport/scroll/native-chat-autoscroll'

const ROW = '[data-index], [data-native-chat-row-key], [data-bot-item-activity-slot]'
const MAX_DEPTH = 12

/** The first row reaching below the top of the view. */
function rowAtTop(scroller: HTMLElement, content: HTMLElement): HTMLElement {
  const top = scroller.getBoundingClientRect().top + 1
  let node = content
  for (let depth = 0; depth < MAX_DEPTH; depth += 1) {
    const next = [...node.children].find(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && child.getBoundingClientRect().bottom > top
    )
    if (!next) {
      break
    }
    node = next
    if (node.matches(ROW)) {
      break
    }
  }
  return node
}

export type KeptPlace = {
  remember: () => void
  restore: (scrollTo: (offset: number) => void) => void
  dropRoom: () => void
}

/** Near the end the browser has to move the view when the input box shrinks or rows fold, because
 *  there is nothing below to show. Empty room below the last row, for as long as it is needed,
 *  lets the view stay on the line being read. */
export function createKeptPlace(
  scrollerOf: () => HTMLElement | null,
  contentOf: () => HTMLElement | null
): KeptPlace {
  let held: { row: HTMLElement; top: number } | null = null
  let room = 0
  const setRoom = (scroller: HTMLElement, next: number): void => {
    if (next !== room) {
      room = next
      scroller.style.paddingBottom = next > 0 ? `${next}px` : ''
    }
  }
  const topOf = (scroller: HTMLElement, row: HTMLElement): number =>
    row.getBoundingClientRect().top - scroller.getBoundingClientRect().top
  const neededRoom = (scroller: HTMLElement, scrollTop: number): number =>
    Math.max(0, Math.ceil(scrollTop + scroller.clientHeight - (scroller.scrollHeight - room)))
  return {
    remember: () => {
      const scroller = scrollerOf()
      const content = contentOf()
      if (!content || !hasMeasurableViewport(scroller)) {
        held = null
        return
      }
      const row = rowAtTop(scroller, content)
      held = { row, top: topOf(scroller, row) }
    },
    restore: (scrollTo) => {
      const scroller = scrollerOf()
      if (!held?.row.isConnected || !hasMeasurableViewport(scroller)) {
        return
      }
      const slipped = topOf(scroller, held.row) - held.top
      const atEnd = scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 1
      const wanted = scroller.scrollTop + slipped
      if (atEnd && slipped > 0.5) {
        setRoom(scroller, neededRoom(scroller, wanted))
        scrollTo(wanted)
      } else if (room > 0) {
        setRoom(scroller, Math.min(room, neededRoom(scroller, scroller.scrollTop)))
      }
    },
    dropRoom: () => {
      held = null
      const scroller = scrollerOf()
      if (scroller) {
        setRoom(scroller, 0)
      }
    }
  }
}
