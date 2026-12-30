// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createKeptPlace } from './kept-place'

const VIEW = 600
const pixels = (value: string): number => Number.parseFloat(value) || 0

/** A chat as a browser lays it out: empty room makes it longer, and padding taller than the box
 *  stretches the box. An empty spacer stands for the rows not drawn yet. */
function drawChat() {
  const rows = { above: 2000, spacer: 0, last: 1000 }
  const height = (): number => rows.above + rows.spacer + rows.last
  const page = { view: VIEW, top: 0 }
  const scroller = document.createElement('div')
  const content = document.createElement('div')
  const above = document.createElement('div')
  const spacer = document.createElement('div')
  const last = document.createElement('div')
  above.dataset.index = '0'
  last.dataset.index = '1'
  content.append(above, spacer, last)
  scroller.append(content)
  document.body.append(scroller)
  const padding = (): number => pixels(scroller.style.paddingBottom)
  const room = (): number => padding() + pixels(scroller.style.getPropertyValue('--kept-room'))
  const box = (): number => Math.max(page.view, padding())
  const end = (): number => Math.max(0, height() + room() - box())
  const top = (): number => Math.min(page.top, end())
  Object.defineProperties(scroller, {
    clientHeight: { get: box },
    scrollHeight: { get: () => height() + room() },
    scrollTop: { get: top }
  })
  Object.defineProperty(last, 'offsetHeight', { get: () => rows.last })
  Object.defineProperty(above, 'offsetHeight', { get: () => rows.above })
  scroller.getBoundingClientRect = () => new DOMRect(0, 0, 700, box())
  content.getBoundingClientRect = () => new DOMRect(0, -top(), 700, height())
  above.getBoundingClientRect = () => new DOMRect(0, -top(), 700, rows.above)
  spacer.getBoundingClientRect = () => new DOMRect(0, rows.above - top(), 700, rows.spacer)
  last.getBoundingClientRect = () =>
    new DOMRect(0, rows.above + rows.spacer - top(), 700, rows.last)
  const place = createKeptPlace()
  const scrollTo = (offset: number): void => {
    page.top = Math.min(offset, end())
  }
  const settle = (): void => {
    page.top = top()
    const align = (row: HTMLElement, line: number): void =>
      scrollTo(top() + row.getBoundingClientRect().top - line)
    place.restore(scroller, scrollTo, align, () => rows.above + rows.spacer)
    if (!place.isLanding()) {
      place.remember(scroller, content)
    }
  }
  return {
    rows,
    page,
    settle,
    box,
    room,
    scrollToEnd: () => scrollTo(Number.POSITIVE_INFINITY),
    returnTo: (line: number) => place.expect(scroller, last, line),
    undraw: () => last.remove(),
    draw: () => content.append(last),
    lineAt: () => rows.above - top()
  }
}

describe('keeping the place in a chat', () => {
  afterEach(() => {
    document.body.replaceChildren()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  /** Coming back: the last row is drawn first, then the rows the spacer stood for. */
  const comeBack = (chat: ReturnType<typeof drawChat>): void => {
    Object.assign(chat.rows, { above: 500, spacer: 1900, last: 200 })
    chat.scrollToEnd()
    chat.settle()
    Object.assign(chat.rows, { above: 2850, spacer: 16, last: 200 })
    chat.scrollToEnd()
    chat.settle()
  }

  it('is not blank after coming back at the end', () => {
    const chat = drawChat()
    comeBack(chat)
    // The last row, 200 px high, ends at the bottom of a box that kept its size.
    expect([chat.box(), chat.lineAt() + 16]).toEqual([VIEW, 400])
  })

  it('adds no empty room, however often the owner comes back', () => {
    const chat = drawChat()
    const rooms = [1, 2, 3, 4, 5].map(() => {
      comeBack(chat)
      return chat.room()
    })
    expect(rooms).toEqual([0, 0, 0, 0, 0])
  })

  it('holds the line with only the room it needs when the message box shrinks', () => {
    const chat = drawChat()
    chat.page.view = 500
    chat.scrollToEnd()
    chat.settle()
    for (let time = 0; time < 5; time += 1) {
      chat.page.view = VIEW
      chat.settle()
      expect([chat.box(), chat.room(), chat.lineAt()]).toEqual([VIEW, 100, -500])
      chat.page.view = 500
      chat.settle()
    }
  })
  it('comes back to the line though the chat takes seconds to draw and then drops older messages', () => {
    vi.useFakeTimers()
    const frames: (() => void)[] = []
    vi.stubGlobal('requestAnimationFrame', (draw: () => void) => frames.push(draw))
    const chat = drawChat()
    chat.rows.above = 4000
    chat.returnTo(-150)
    vi.advanceTimersByTime(3000)
    frames.forEach((draw) => draw())
    chat.settle()
    expect(chat.lineAt()).toBe(-150)
    // Older messages go, and the row being read is not drawn where the view ends up.
    chat.rows.above = 1000
    chat.undraw()
    chat.settle()
    chat.draw()
    chat.settle()
    expect(chat.lineAt()).toBe(-150)
  })
})
