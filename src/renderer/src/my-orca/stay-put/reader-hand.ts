import {
  readerGestureDirection,
  type ReaderGesture
} from '@/components/native-chat/viewport/scroll/native-chat-autoscroll'

/** Smooth scrolling keeps moving for a moment after the last wheel tick or key. */
const STILL_MOVING_MS = 700

export type ReaderHand = {
  note: (gesture: ReaderGesture) => void
  letGo: () => void
  rest: () => void
  isMoving: () => boolean
}

/** Whether the owner is moving the view now. A layout change also fires scroll events, and those
 *  must never count as the owner reaching the bottom. */
export function createReaderHand(now: () => number = () => performance.now()): ReaderHand {
  let movedAt = Number.NEGATIVE_INFINITY
  let holdsScrollbar = false
  return {
    note: (gesture) => {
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
      movedAt = Number.NEGATIVE_INFINITY
    },
    isMoving: () => holdsScrollbar || now() - movedAt < STILL_MOVING_MS
  }
}
