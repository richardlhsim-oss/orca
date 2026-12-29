import { describe, expect, it } from 'vitest'
import type { Bot } from '#shared/bot-types'
import type { BotItem, BotItemEvent } from '#shared/bots/items/bot-items'
import { makeTestBotItem } from '#shared/bots/items/bot-item.test-fixture'
import {
  isCollapsed,
  matchesNeedsYou,
  needsYouEvents,
  needsYouRows,
  settleNeedsYou,
  sortNeedsYou,
  withCollapsed
} from './needs-you-list'

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the list reads only a bot's id and host.
const bot = { id: 'bot-a', hostId: 'local' } as Bot
const ask = (eventId: string, text = 'Which one?') => ({ eventId, text })
const needing = (number: number, fields: Partial<BotItem> = {}): BotItem =>
  makeTestBotItem(number, { status: 'needs_you', question: ask(`e${number}`), ...fields })
const rowsOf = (...items: BotItem[]) => needsYouRows(items, () => bot)
const numbers = (rows: readonly { item: BotItem }[]) => rows.map((row) => row.item.number)
const comment = (id: string, kind: 'bot' | 'owner', text: string): BotItemEvent => ({
  id,
  kind: 'commented',
  actor: kind === 'bot' ? { kind, botId: 'bot-a', chatId: 'chat-home' } : { kind },
  data: { text },
  at: 1
})

describe('the Needs you list', () => {
  it('keeps only items that need the owner', () => {
    expect(
      numbers(
        rowsOf(
          needing(1),
          makeTestBotItem(2, { status: 'working' }),
          makeTestBotItem(3, { status: 'waiting' }),
          makeTestBotItem(4, { status: 'done' })
        )
      )
    ).toEqual([1])
  })

  it('sorts by latest activity, or by title without regard to case', () => {
    const rows = rowsOf(
      needing(1, { title: 'beta', lastActivityAt: 10 }),
      needing(2, { title: 'Alpha 10', lastActivityAt: 30 }),
      needing(3, { title: 'alpha 2', lastActivityAt: 20 })
    )
    expect(numbers(sortNeedsYou(rows, 'recent', 100))).toEqual([2, 3, 1])
    expect(numbers(sortNeedsYou(rows, 'title', 100))).toEqual([3, 2, 1])
  })

  it('searches the title, question and latest comment', () => {
    const item = needing(1, { title: 'Budget sheet', question: ask('e1', 'Pick a colour') })
    expect(matchesNeedsYou(item, 'Vendor replied', 'budget')).toBe(true)
    expect(matchesNeedsYou(item, 'Vendor replied', 'colour')).toBe(true)
    expect(matchesNeedsYou(item, 'Vendor replied', 'vendor')).toBe(true)
    expect(matchesNeedsYou(item, undefined, 'vendor')).toBe(false)
    expect(matchesNeedsYou(item, undefined, '  ')).toBe(true)
  })

  it('collapses one item until it gets a new question', () => {
    const [first, second] = [needing(1), needing(2)]
    const collapsed = withCollapsed({}, [first], true)
    expect(isCollapsed(collapsed, first)).toBe(true)
    expect(isCollapsed(collapsed, second)).toBe(false)
    expect(isCollapsed(collapsed, { ...first, question: ask('e99') })).toBe(false)
  })

  it('collapses and expands all without forgetting items not listed', () => {
    const [first, second, unlisted] = [needing(1), needing(2), needing(3)]
    const all = withCollapsed(withCollapsed({}, [unlisted], true), [first, second], true)
    expect([first, second, unlisted].map((item) => isCollapsed(all, item))).toEqual([
      true,
      true,
      true
    ])
    const none = withCollapsed(all, [first, second], false)
    expect([first, second, unlisted].map((item) => isCollapsed(none, item))).toEqual([
      false,
      false,
      true
    ])
  })

  it('keeps every row in place while held, then follows the new order', () => {
    const shown = rowsOf(needing(1), needing(2), needing(3))
    const next = rowsOf(needing(4), needing(3), needing(1))
    const held = settleNeedsYou(shown, next, true)
    expect(numbers(held)).toEqual([1, 2, 3, 4])
    expect(held.map((row) => row.gone === true)).toEqual([false, true, false, false])
    expect(numbers(settleNeedsYou(held, next, false))).toEqual([4, 3, 1])
  })

  it('shows the open question and what came after it', () => {
    const events = [
      comment('e1', 'bot', 'Old news'),
      comment('e2', 'bot', 'Which one?'),
      comment('e3', 'bot', 'More detail')
    ]
    expect(needsYouEvents(needing(2), events).map((event) => event.id)).toEqual(['e2', 'e3'])
    const noQuestion = needing(5, { question: null })
    expect(needsYouEvents(noQuestion, events).map((event) => event.id)).toEqual(['e3'])
  })
})
