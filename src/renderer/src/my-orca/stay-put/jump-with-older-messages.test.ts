// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import type { Virtualizer } from '@tanstack/react-virtual'
import { expect, it, vi } from 'vitest'
import { useNativeChatViewportAlign } from '@/components/native-chat/viewport/virtualization/use-native-chat-viewport-align'
import { createProgrammaticScrollMarks } from '@/lib/list-interaction/virtualized-scrolling/programmatic-scroll-marks'

/** A chat whose rows are 100 px, with a jump that landed on the row "c". */
function landed() {
  const container = document.createElement('div')
  Object.defineProperties(container, {
    scrollHeight: { value: 5000 },
    clientHeight: { value: 600 }
  })
  let keys = ['a', 'b', 'c', 'd']
  let extra = 0
  const scrollToIndex = vi.fn((index: number) => {
    container.scrollTop = index * 100 + extra
  })
  const scrollToOffset = vi.fn()
  const list = {
    scrollElement: container,
    options: { scrollPaddingStart: 0, getItemKey: (index: number) => keys[index] },
    getOffsetForIndex: (index: number) => [index * 100 + extra, 'start'],
    scrollToIndex,
    scrollToOffset
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the parts a jump uses.
  const virtualizer = list as unknown as Virtualizer<HTMLDivElement, Element>
  const scrollRef = { current: container }
  const shared = {
    scrollRef,
    virtualizer,
    finishReaderTakeover: () => {},
    programmaticScrollMarks: createProgrammaticScrollMarks(),
    holdJumpDrawnAbove: () => {},
    isVisible: true
  }
  const view = renderHook(({ itemKeys }) => useNativeChatViewportAlign({ ...shared, itemKeys }), {
    initialProps: { itemKeys: keys }
  })
  const row = document.createElement('div')
  row.dataset.index = '2'
  view.result.current.alignToViewportTop(row)
  view.result.current.isAlignPending()
  const addOlder = (measuredAs: number): void => {
    keys = ['x', 'y', ...keys]
    container.scrollTop += 200
    extra = measuredAs - 200
    view.rerender({ itemKeys: keys })
  }
  return { container, view, scrollToIndex, scrollToOffset, addOlder }
}

it('keeps a jump on its message when older ones arrive with another height than expected', () => {
  const { container, scrollToIndex, scrollToOffset, addOlder } = landed()
  addOlder(140)
  expect(scrollToIndex).toHaveBeenLastCalledWith(4, { align: 'start', behavior: 'auto' })
  expect(scrollToOffset).not.toHaveBeenCalled()
  expect(container.scrollTop).toBe(340)
})

it('does not pull back a view that left the message', () => {
  const { container, view, scrollToIndex, addOlder } = landed()
  container.scrollTop = 900
  view.result.current.isAlignPending()
  addOlder(140)
  expect(scrollToIndex).toHaveBeenCalledTimes(1)
  expect(container.scrollTop).toBe(1100)
})
