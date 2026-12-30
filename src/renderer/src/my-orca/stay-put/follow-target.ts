/** Where a message begins, in the scroller's content. */
export type MessageStart = { key: string; at: number }

export type FollowStops = {
  /** Following begins at `scrollTop`: messages that start above it were skipped by the owner. */
  begin: () => void
  /** Sorts messages not seen before into those ahead of `from` and those the owner has passed. */
  sort: (starts: readonly MessageStart[], from: number) => void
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

/** The list also moves itself while its rows are measured, so a message once ahead of the view stays
 *  one to stop at, and one already passed never becomes one. */
export function createFollowStops(): FollowStops {
  const isAhead = new Map<string, boolean>()
  const sort: FollowStops['sort'] = (starts, from) => {
    for (const { key, at } of starts) {
      if (!isAhead.has(key)) {
        isAhead.set(key, at >= from - 1)
      }
    }
  }
  return {
    begin: () => isAhead.clear(),
    sort,
    target: ({ scrollTop, end, wanted = end, starts }) => {
      sort(starts, scrollTop)
      const limit = Math.min(...starts.filter(({ key }) => isAhead.get(key)).map(({ at }) => at))
      const offset = Math.min(wanted, end)
      return limit <= offset ? { offset: limit, stops: true } : { offset, stops: false }
    }
  }
}
