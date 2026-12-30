/** A chat opens at its end and takes a moment to measure its rows. */
const OPENED_QUIET_MS = 400
const OPENED_LIMIT_MS = 1500

export type ChatOpening = {
  isOpen: () => boolean
  /** Its rows changed: wait for them to be quiet again. */
  settle: (settled: () => void) => void
  pause: () => void
  done: () => void
  reset: () => void
}

/** Until a chat just opened has settled, it stays at its end. */
export function createChatOpening(): ChatOpening {
  let isOpen = true
  let quiet = 0
  let limit = 0
  const pause = (): void => {
    window.clearTimeout(quiet)
    window.clearTimeout(limit)
    quiet = limit = 0
  }
  const done = (): void => {
    pause()
    isOpen = false
  }
  return {
    isOpen: () => isOpen,
    settle: (settled) => {
      if (!isOpen) {
        return
      }
      const finish = (): void => {
        done()
        settled()
      }
      window.clearTimeout(quiet)
      quiet = window.setTimeout(finish, OPENED_QUIET_MS)
      if (limit === 0) {
        limit = window.setTimeout(finish, OPENED_LIMIT_MS)
      }
    },
    pause,
    done,
    reset: () => {
      pause()
      isOpen = true
    }
  }
}
