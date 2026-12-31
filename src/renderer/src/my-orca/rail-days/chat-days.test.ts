import { expect, it } from 'vitest'
import type { NativeChatTranscriptSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import { dayStarts } from '#shared/my-orca/day-starts'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import { DAY_LABEL_PX, chatDays, marksOfDays, placeDayLabels } from './chat-days'
import { outlineWithDayStarts } from './outline-day-starts'

const at = (day: string, time = '12:00'): number => new Date(`${day}T${time}:00`).getTime()
const dayKey = (date: Date): string =>
  `${date.getDate()}/${date.getMonth() + 1}/${date.getFullYear()}`

type Row = { id: string; timestamp: number | null; role?: 'user' | 'assistant'; starts?: true }

const loaded = (rows: readonly Row[]): NativeChatTranscriptSlot[] =>
  rows.map(({ id, timestamp, role = 'user', starts }) => {
    const slot = {
      kind: 'message',
      message: { id, role, timestamp, blocks: [{ type: 'text', text: id }] },
      startsMessage: starts
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fields the days read.
    return slot as unknown as NativeChatTranscriptSlot
  })

const older = (id: string, sequence: number, timestamp: number) => ({
  id,
  sequence,
  timestamp,
  slotIndex: null,
  text: id,
  hasImages: false
})

it('lists each day once, over the turn of the year, with days that are not loaded', () => {
  const days = chatDays(
    [older('a', 1, at('2026-12-30')), older('b', 5, at('2026-12-30', '23:59'))],
    loaded([
      { id: 'c', timestamp: at('2026-12-31') },
      { id: 'd', timestamp: at('2027-01-01', '00:01') },
      { id: 'e', timestamp: at('2027-01-01', '09:00') }
    ]),
    false,
    dayKey
  )
  expect(days.map(({ key, id, sequence }) => [key, id, sequence])).toEqual([
    ['30/12/2026', 'a', 1],
    ['31/12/2026', 'c', undefined],
    ['1/1/2027', 'd', undefined]
  ])
})

it('gives a message without a stored time no day', () => {
  const rows = loaded([
    { id: 'a', timestamp: null },
    { id: 'b', timestamp: 0 },
    { id: 'c', timestamp: at('2026-12-31') }
  ])
  expect(chatDays(null, rows, true, dayKey).map(({ id }) => id)).toEqual(['c'])
})

it('starts a day at an answer and puts its date at the next mark', () => {
  const rows = loaded([
    { id: 'ask', timestamp: at('2026-12-30') },
    { id: 'step', timestamp: at('2026-12-31', '00:10'), role: 'assistant' },
    { id: 'report', timestamp: at('2026-12-31', '08:00'), role: 'assistant', starts: true },
    { id: 'next', timestamp: at('2026-12-31', '09:00') }
  ])
  expect(chatDays(null, rows, true, dayKey).map(({ id, markId }) => [id, markId])).toEqual([
    ['ask', 'ask'],
    ['report', 'next']
  ])
})

it('never lets two dates overlap and always shows the first and the latest', () => {
  for (const marks of [[0], [0, 0], [0, 11, 22, 33], [0, 2, 4, 6, 8], [5, 5, 5, 200]]) {
    const placed = placeDayLabels(marks)
    expect(placed[0]?.index).toBe(0)
    expect(placed.at(-1)?.index).toBe(marks.length - 1)
    for (const [index, { y }] of placed.slice(1).entries()) {
      expect(y - placed[index]!.y).toBeGreaterThanOrEqual(DAY_LABEL_PX)
    }
  }
})

it('makes room for a third date when three days stand close together', () => {
  expect(placeDayLabels([0, 8, 16]).map(({ index }) => index)).toEqual([0, 1, 2])
})

it('keeps the marks of the first and the latest day when there are too many days', () => {
  const rows = loaded(
    Array.from({ length: 90 }, (_, day) => ({
      id: `m${day}`,
      timestamp: Date.UTC(2026, 0, day + 1, 12)
    }))
  )
  const kept = marksOfDays(chatDays(null, rows, true, dayKey), 20)
  expect(kept).toHaveLength(10)
  expect([kept[0], kept.at(-1)]).toEqual(['m0', 'm89'])
})

it('finds the first message of each day in a stored chat, skipping steps and withdrawn ones', () => {
  const message = (
    id: string,
    role: 'user' | 'assistant',
    timestamp: number | null
  ): NativeChatMessage => ({
    id,
    role,
    timestamp,
    blocks: [{ type: 'text', text: id }],
    source: 'transcript'
  })
  const transcript = [
    message('ask', 'user', at('2026-12-30')),
    message('step', 'assistant', at('2026-12-31', '00:10')),
    message('gone', 'user', at('2026-12-31', '07:00')),
    message('report', 'assistant', at('2026-12-31', '08:00')),
    message('next', 'user', at('2026-12-31', '09:00'))
  ]
  const starts = dayStarts(
    transcript,
    ['t1', 't1', 't2', 't3', 't4'],
    new Map(transcript.map(({ id }, index) => [id, index + 1])),
    new Set(['gone'])
  )
  expect(starts.map(({ itemId, sequence }) => [itemId, sequence])).toEqual([
    ['ask', 1],
    ['report', 4]
  ])
})

it('adds a day that starts with an answer to the list for the scroll bar, in order', () => {
  const entry = (itemId: string, sequence: number) => ({
    itemId,
    sequence,
    timestamp: 1,
    preview: itemId,
    imageCount: 0
  })
  const listed = outlineWithDayStarts({
    entries: [entry('ask', 1), entry('next', 9)],
    dayStarts: [
      { itemId: 'ask', sequence: 1, timestamp: 1 },
      { itemId: 'report', sequence: 4, timestamp: 2 }
    ]
  })
  expect(listed.map(({ itemId, dayStartOnly }) => [itemId, dayStartOnly])).toEqual([
    ['ask', undefined],
    ['report', true],
    ['next', undefined]
  ])
})
