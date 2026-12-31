import { expect, it } from 'vitest'
import type { NativeChatTranscriptSlot } from '@/components/native-chat/conversation/slots/native-chat-transcript-slots'
import { isLongMessage, markMessages } from './slot-marks'

type Row = {
  id: string
  role: 'user' | 'assistant' | 'system' | 'reasoning'
  turn?: string
  at?: number | null
  /** The turn's bar on this row: its start and length in seconds, or still running. */
  bar?: { from: number | null; seconds: number | null; above?: boolean }
  from?: boolean
  drawn?: boolean
}

function marked(rows: readonly Row[]) {
  const slots = rows.map(({ id, role, turn, at = 1000, bar, from, drawn = true }) => {
    const slot = {
      kind: 'message',
      message: {
        id,
        role,
        timestamp: at,
        blocks: [{ type: 'text', text: id }],
        ...(from ? { from: { kind: 'agent' } } : {})
      },
      turnKey: turn,
      status: bar && { startedAt: bar.from, workedSeconds: bar.seconds, thinking: false },
      statusAbove: bar?.above,
      drawsMessage: drawn,
      estimatedHeight: 100
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fields the marks read.
    return slot as unknown as NativeChatTranscriptSlot
  })
  markMessages(slots)
  return slots.map((slot) => (slot.kind === 'message' ? slot : null)!)
}

/** Where a line stands: "|" under a row, "/" above a row's own bar. */
const lines = (rows: readonly Row[]): string =>
  marked(rows)
    .map((slot) => slot.message.id + (slot.lineAboveBar ? '/' : '') + (slot.lineBelow ? '|' : ''))
    .join(' ')

const ASK: Row = { id: 'ask', role: 'user', turn: 't1', bar: { from: 5000, seconds: 63 } }

it('draws one line between messages and none between the steps of one', () => {
  expect(
    lines([
      ASK,
      { id: 'thought', role: 'reasoning', turn: 't1' },
      { id: 'step', role: 'assistant', turn: 't1' },
      { id: 'notice', role: 'system' },
      { id: 'mail', role: 'user', from: true, turn: 't1' },
      { id: 'reply', role: 'assistant', turn: 't1' },
      { id: 'ask2', role: 'user', turn: 't2', bar: { from: 9000, seconds: null } },
      { id: 'step2', role: 'assistant', turn: 't2' }
    ])
  ).toBe('ask/ thought step notice mail reply| ask2/ step2')
})

it('starts a new message at a report that opens a turn, and at a turn without a prompt', () => {
  expect(
    lines([
      ASK,
      { id: 'reply', role: 'assistant', turn: 't1' },
      { id: 'report', role: 'user', from: true, turn: 't2', bar: { from: 9000, seconds: 2 } },
      { id: 'reply2', role: 'assistant', turn: 't2' },
      { id: 'woken', role: 'assistant', turn: 't3', bar: { from: 9500, seconds: 2, above: true } }
    ])
  ).toBe('ask/ reply| report/ reply2| woken')
})

it('sets off a message sent into a running turn, and dates the rest of the reply', () => {
  const rows = marked([
    ASK,
    { id: 'part', role: 'assistant', turn: 't1' },
    { id: 'more', role: 'user', turn: 't1' },
    { id: 'rest', role: 'assistant', turn: 't1', at: 7000 },
    { id: 'end', role: 'assistant', turn: 't1', at: 8000 }
  ])
  expect(rows.map((slot) => slot.lineBelow === true)).toEqual([false, true, true, false, false])
  expect(rows.map((slot) => slot.startedAtStamp)).toEqual([
    undefined,
    undefined,
    undefined,
    7000,
    undefined
  ])
})

it('ends a reply when its turn ended, and says nothing where no end was stored', () => {
  const end = (bar: Row['bar'], at?: number | null) =>
    marked([
      { ...ASK, bar },
      { id: 'reply', role: 'assistant', turn: 't1', at }
    ])[1]?.endedAt
  expect(end({ from: 5000, seconds: 63 })).toBe(68_000)
  expect(end({ from: null, seconds: 63 })).toBeNull()
  expect(marked([{ id: 'old', role: 'assistant', at: null }])[0]?.endedAt).toBeNull()
})

it('gives no start time to a message without one, nor to one that may start further up', () => {
  const undated = marked([
    { ...ASK, bar: undefined, at: null },
    { id: 'reply', role: 'assistant', turn: 't1', at: null }
  ])
  expect(undated.map((slot) => slot.startedAtStamp)).toEqual([undefined, undefined])
  expect(marked([{ id: 'tail', role: 'assistant', turn: 't1' }])[0]?.startedAtStamp).toBeUndefined()
})

it('keeps room for what it adds', () => {
  const [ask, reply] = marked([
    ASK,
    { id: 'reply', role: 'assistant', turn: 't1' },
    { ...ASK, id: 'b', turn: 't2' }
  ])
  expect([ask?.estimatedHeight, ask?.marksHeight]).toEqual([135, 35])
  expect([reply?.estimatedHeight, reply?.marksHeight]).toEqual([117, 17])
})

it('calls a message long past ten lines', () => {
  expect(isLongMessage(Array(10).fill('line').join('\n'))).toBe(false)
  expect(isLongMessage(Array(11).fill('line').join('\n'))).toBe(true)
  expect(isLongMessage('x'.repeat(801))).toBe(true)
})
