const MAX_FRAMES = 30

/** Rings a message the view just went to, once its row is drawn. */
export function flashMessage(scroller: HTMLElement | null, selector: string): void {
  let left = MAX_FRAMES
  const paint = (): void => {
    const row = scroller?.querySelector<HTMLElement>(selector)
    if (row) {
      const ring = { outline: '2px solid var(--color-theme-accent)', outlineOffset: '-2px' }
      row.animate([ring, { ...ring, offset: 0.4 }, { ...ring, outlineColor: 'transparent' }], {
        duration: 1500
      })
    } else if (--left > 0) {
      requestAnimationFrame(paint)
    }
  }
  requestAnimationFrame(paint)
}
