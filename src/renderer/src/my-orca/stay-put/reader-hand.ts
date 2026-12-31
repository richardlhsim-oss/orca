import {
  readerGestureDirection,
  type ReaderGesture
} from '@/components/native-chat/viewport/scroll/native-chat-autoscroll'

/** Smooth scrolling keeps moving for a moment after the last wheel tick or key. */
const STILL_MOVING_MS = 700
const ROUNDING_PX = 4

export type ReaderHand = {
  /** `end`: the lowest offset there is now, for an owner who is not at it yet. */
  note: (gesture: ReaderGesture, end?: number) => void
  letGo: () => void
  rest: () => void
  isMoving: () => boolean
  /** True once when the owner scrolled down to that end, even if a reply has moved it since. */
  arrives: (scrollTop: number) => boolean
}

/** Whether the owner is moving the view now. A layout change also fires scroll events, and those
 *  must never count as the owner reaching the bottom. */
export function createReaderHand(now: () => number = () => performance.now()): ReaderHand {
  let movedAt = Number.NEGATIVE_INFINITY
  let holdsScrollbar = false
  let end = Number.POSITIVE_INFINITY
  const isMoving = (): boolean => holdsScrollbar || now() - movedAt < STILL_MOVING_MS
  return {
    note: (gesture, lowest = Number.POSITIVE_INFINITY) => {
      end = readerGestureDirection(gesture) === 1 ? lowest : Number.POSITIVE_INFINITY
      if (gesture.kind === 'scrollbar-press') {
        holdsScrollbar = true
      }
      if (
        gesture.kind === 'touch-drag' ||
        holdsScrollbar ||
        readerGestureDirection(gesture) !== 0
      ) {
        movedAt = now()
      }
    },
    letGo: () => {
      if (holdsScrollbar) {
        holdsScrollbar = false
        movedAt = now()
      }
    },
    rest: () => {
      end = Number.POSITIVE_INFINITY
      movedAt = Number.NEGATIVE_INFINITY
    },
    isMoving,
    arrives: (scrollTop) => {
      if (!isMoving() || scrollTop < end - ROUNDING_PX) {
        return false
      }
      end = Number.POSITIVE_INFINITY
      return true
    }
  }
}
