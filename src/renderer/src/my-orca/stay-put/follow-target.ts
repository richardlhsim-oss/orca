/** Where following may move the view: to the end, or only until the first message the owner has not
 *  read reaches the top. `starts` are where such messages begin, in the scroller's content. */
export function followTarget({
  scrollTop,
  end,
  wanted = end,
  starts
}: {
  scrollTop: number
  end: number
  /** One step of an animated move towards the end. */
  wanted?: number
  starts: readonly number[]
}): { offset: number; stops: boolean } {
  // A message whose start is already above the top was skipped by the owner, so it holds nothing.
  const ahead = starts.filter((start) => start >= scrollTop - 1)
  const limit = ahead.length > 0 ? Math.min(...ahead) : Number.POSITIVE_INFINITY
  const offset = Math.min(wanted, end)
  return limit <= offset ? { offset: limit, stops: true } : { offset, stops: false }
}
