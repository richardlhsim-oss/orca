import { describe, expect, it } from 'vitest'
import {
  firstReadRecord,
  lookAtChat,
  markRead,
  NOTHING_UNREAD,
  unreadUnits,
  type UnreadUnit
} from './read-position'

const reply = (key: string, at: number, growing = false): UnreadUnit => ({
  key,
  at: [at, 0],
  ...(growing ? { growing: true } : {})
})
const chat = [reply('a', 1), reply('b', 3), reply('c', 5)]
const none = new Set<string>()

describe('read position', () => {
  it('starts a chat with no record at the owner’s own last message', () => {
    const record = firstReadRecord([
      [2, 0],
      [4, 0],
      [0, 0]
    ])
    expect(unreadUnits(chat, record).map((unit) => unit.key)).toEqual(['c'])
  })

  it('counts a skipped message as unread after a later one was seen', () => {
    const record = markRead(chat, { through: [1, 0], seen: [] }, new Set(['c']), false)
    expect(record).toEqual({ through: [1, 0], seen: ['c'] })
    expect(unreadUnits(chat, record).map((unit) => unit.key)).toEqual(['b'])
    expect(markRead(chat, record, new Set(['b']), false)).toEqual({ through: [5, 0], seen: [] })
  })

  it('never marks a message still being written as read', () => {
    const units = [reply('a', 1, true)]
    const record = { through: [0, 0] as const, seen: [] }
    expect(markRead(units, record, new Set(['a']), false)).toBe(record)
  })

  it('does not pass over older messages that are not loaded', () => {
    const record = markRead(chat, { through: [0, 0], seen: [] }, new Set(['a', 'b', 'c']), true)
    expect(record.through).toEqual([0, 0])
    expect(record.seen).toEqual(['a', 'b', 'c'])
  })

  it('puts the divider above the first unread message and keeps it once read', () => {
    const away = lookAtChat({
      units: chat,
      record: { through: [1, 0], seen: [] },
      view: NOTHING_UNREAD,
      onScreen: none,
      arriving: false,
      hasGap: false
    })
    expect(away.view).toEqual({ divider: 'b', settled: false, unread: ['b', 'c'] })
    const seen = lookAtChat({
      units: chat,
      record: away.record,
      view: away.view,
      onScreen: new Set(['b', 'c']),
      arriving: false,
      hasGap: false
    })
    expect(seen.view).toEqual({ divider: 'b', settled: true, unread: [] })
    expect(seen.record).toEqual({ through: [5, 0], seen: [] })
  })
})
