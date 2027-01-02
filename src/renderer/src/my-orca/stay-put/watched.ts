/** False while the window is hidden, or a page or dialog lies over the chat. A menu that only blocks
 *  clicks leaves the page itself under the pointer. */
export function isWatched(scroller: HTMLElement): boolean {
  if (document.hidden) {
    return false
  }
  const { left, right, top, bottom } = scroller.getBoundingClientRect()
  const middle = (top + bottom) / 2
  return [left + 8, (left + right) / 2, right - 24].some((x) => {
    const shown = document.elementFromPoint(x, middle)
    return shown === null || scroller.contains(shown) || shown.contains(scroller)
  })
}
