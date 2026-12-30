import './kept-place.css'
import { hasMeasurableViewport } from '@/components/native-chat/viewport/scroll/native-chat-autoscroll'

const ROW = '[data-index], [data-native-chat-row-key], [data-bot-item-activity-slot]'
const MAX_DEPTH = 12
/** Less of a row than this shows no line of it. */
const LINE_PX = 16
/** Rows drawn on arrival are measured, and older pages dropped, for about this long. */
const LANDING_MS = 1500

/** The first row reaching below the top of the view; null while only the empty space that stands
 *  for rows not drawn yet is there, because that space moves once they are. */
function rowAtTop(scroller: HTMLElement, content: HTMLElement): HTMLElement | null {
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
      return node
    }
  }
  return node.childElementCount === 0 && node.textContent.trim() !== '' ? node : null
}

type Drawn = HTMLElement | null
type Held = { row: HTMLElement; top: number; scrollTop: number; pane: string }
export type KeptPlace = {
  remember: (scroller: Drawn, content: Drawn) => void
  /** Coming back to a chat: the row belongs `top` px below the top of the view. */
  expect: (scroller: Drawn, row: HTMLElement, top: number) => void
  /** Holds the remembered place through the measuring that follows an arrival. */
  land: () => void
  isLanding: () => boolean
  restore: (
    scroller: Drawn,
    scrollTo: (offset: number) => void,
    alignRow: (row: HTMLElement, top: number) => void,
    /** Where a row not drawn now is expected to begin, in the scroller's content. */
    startOfRow?: (key: string) => number | undefined
  ) => void
  trimRoom: (scroller: Drawn) => void
  dropRoom: (scroller: Drawn) => void
}

/** Near the end the browser has to move the view when the input box shrinks or rows fold, because
 *  there is nothing below to show. Empty room below the last row, for as long as it is needed,
 *  lets the view stay on the line being read. */
export function createKeptPlace(): KeptPlace {
  let held: Held | null = null
  let room = 0
  let landsUntil = 0
  let isBack = false
  const land = (): void => {
    landsUntil = Number.POSITIVE_INFINITY
    // A long chat can take seconds to draw, so the time counts from its first frame.
    requestAnimationFrame(() => {
      if (landsUntil === Number.POSITIVE_INFINITY) {
        landsUntil = performance.now() + LANDING_MS
      }
    })
  }
  const setRoom = (scroller: HTMLElement, next: number): void => {
    if (next === room) {
      return
    }
    room = next
    scroller.toggleAttribute('data-kept-room', next > 0)
    if (next > 0) {
      scroller.style.setProperty('--kept-room', `${next}px`)
    } else {
      scroller.style.removeProperty('--kept-room')
    }
  }
  const topOf = (scroller: HTMLElement, row: HTMLElement): number =>
    row.getBoundingClientRect().top - scroller.getBoundingClientRect().top
  const paneOf = (scroller: HTMLElement): string => {
    const pane = scroller.closest('[data-native-chat-root]') ?? document.documentElement
    return `${pane.clientWidth}x${pane.clientHeight}`
  }
  const neededRoom = (scroller: HTMLElement, scrollTop: number): number =>
    Math.max(0, Math.ceil(scrollTop + scroller.clientHeight - (scroller.scrollHeight - room) - 0.5))
  /** A row drawn again is another element for the same message. */
  const isDrawn = (scroller: HTMLElement, place: Held): boolean => {
    const key = place.row.dataset.nativeChatRowKey
    if (!place.row.isConnected && key !== undefined) {
      place.row =
        scroller.querySelector<HTMLElement>(`[data-native-chat-row-key="${CSS.escape(key)}"]`) ??
        place.row
    }
    return place.row.isConnected && place.row.offsetHeight + place.top >= LINE_PX
  }
  const isLanding = (): boolean => performance.now() < landsUntil
  /** How far the browser moved the view because the end came closer; other moves are meant. */
  const clampedBy = (scroller: HTMLElement, { row, top, scrollTop, pane }: Held): number => {
    const end = scroller.scrollHeight - scroller.clientHeight
    const isClamped = scrollTop > end + 0.5 && scroller.scrollTop >= end - 1
    // A chat given another size shows its end again.
    if (!isClamped || pane !== paneOf(scroller)) {
      return 0
    }
    const slipped = topOf(scroller, row) - top
    return slipped > 0.5 ? slipped : 0
  }
  return {
    remember: (scroller, content) => {
      landsUntil = 0
      isBack = false
      if (!content || !hasMeasurableViewport(scroller)) {
        held = null
        return
      }
      const row = rowAtTop(scroller, content)
      held = row && {
        row,
        top: topOf(scroller, row),
        scrollTop: scroller.scrollTop,
        pane: paneOf(scroller)
      }
    },
    expect: (scroller, row, top) => {
      held = scroller && { row, top, scrollTop: Number.POSITIVE_INFINITY, pane: paneOf(scroller) }
      isBack = true
      land()
    },
    land,
    isLanding,
    restore: (scroller, scrollTo, alignRow, startOfRow) => {
      if (!held || !hasMeasurableViewport(scroller)) {
        return
      }
      const { top } = held
      if (!isDrawn(scroller, held)) {
        const key = held.row.dataset.nativeChatRowKey
        const isGone = isBack && isLanding() && !held.row.isConnected
        const start = isGone && key !== undefined ? startOfRow?.(key) : undefined
        if (start !== undefined) {
          scrollTo(start - top)
        }
        return
      }
      const { row } = held
      const slipped = isLanding() ? topOf(scroller, row) - top : clampedBy(scroller, held)
      const wanted = scroller.scrollTop + slipped
      if (isLanding() || slipped > 0) {
        setRoom(scroller, neededRoom(scroller, wanted))
      }
      if (Math.abs(slipped) <= 0.5) {
        return
      }
      if (isBack && isLanding()) {
        // Aligned to its row, a landing outlasts the measuring of the rows above it.
        alignRow(row, top)
      } else {
        scrollTo(wanted)
      }
    },
    trimRoom: (scroller) => {
      if (room > 0 && hasMeasurableViewport(scroller)) {
        setRoom(scroller, Math.min(room, neededRoom(scroller, scroller.scrollTop)))
      }
    },
    dropRoom: (scroller) => {
      held = null
      landsUntil = 0
      if (scroller) {
        setRoom(scroller, 0)
      }
    }
  }
}
