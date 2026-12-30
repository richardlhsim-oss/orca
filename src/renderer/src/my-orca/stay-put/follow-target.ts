/** Where a message begins, in the scroller's content. */
export type MessageStart = { key: string; at: number }

export type FollowStops = {
  /** Following begins at `scrollTop`: messages that start above it were skipped by the owner. */
  begin: () => void
  /** Where following may move the view: to the end, or only until the first message the owner has
   *  not read reaches the top. */
  target: (move: {
    scrollTop: number
    end: number
    /** One step of an animated move towards the end. */
    wanted?: number
    starts: readonly MessageStart[]
  }) => { offset: number; stops: boolean }
}

/** The list also moves itself while its rows are measured and can pass a start by a few pixels, so a
 *  message once ahead of the view stays one to stop at. */
export function createFollowStops(): FollowStops {
  const ahead = new Set<string>()
  return {
    begin: () => ahead.clear(),
    target: ({ scrollTop, end, wanted = end, starts }) => {
      let limit = Number.POSITIVE_INFINITY
      for (const { key, at } of starts) {
        if (at >= scrollTop - 1) {
          ahead.add(key)
        }
        if (ahead.has(key)) {
          limit = Math.min(limit, at)
        }
      }
      const offset = Math.min(wanted, end)
      return limit <= offset ? { offset: limit, stops: true } : { offset, stops: false }
    }
  }
}
