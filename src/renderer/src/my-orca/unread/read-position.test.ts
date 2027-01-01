import { expect, it } from 'vitest'
import { groupCutOffs } from './group-turn-text'
import { groupPlaceOf, groupUnreadUnits } from './use-group-unread'
import {
  firstReadRecord,
  hasUnreadGap,
  markRead,
  markReadUpTo,
  settleRecord,
  unreadMessages,
  type LoadedChat,
  type ReadOrder
} from './read-position'

const at = (sequence: number): ReadOrder => [sequence, 0]
const chat = (sequences: number[], rest: Partial<LoadedChat> = {}): LoadedChat => ({
  messages: sequences.map((sequence) => ({ key: `m${sequence}`, at: at(sequence) })),
  own: [],
  oldest: at(sequences[0] ?? 1),
  openFrom: null,
  hasOlder: false,
  ...rest
})
const keys = (...args: Parameters<typeof unreadMessages>): string[] =>
  unreadMessages(...args).map(({ key }) => key)

it('starts a new chat at the owner’s own last message', () => {
  const loaded = chat([2, 4, 6], { own: [at(3)] })
  expect(keys(loaded, firstReadRecord(loaded))).toEqual(['m4', 'm6'])
})

it('keeps counting messages whose rows are no longer loaded', () => {
  const all = chat([2, 4, 6])
  const record = settleRecord(all, { through: at(1), seen: [], unread: [] })
  const tail = chat([6], { hasOlder: true })
  expect(keys(tail, record)).toEqual(['m2', 'm4', 'm6'])
  expect(keys(tail, markRead(record, new Set(['m2'])))).toEqual(['m4', 'm6'])
})

it('does not lose a reply that finishes after a later report arrived', () => {
  const start = { through: at(1), seen: [], unread: [] }
  const writing = chat([9], { openFrom: at(5) })
  const record = markRead(settleRecord(writing, start), new Set(['m9']))
  expect(keys(writing, record)).toEqual([])
  const finished = chat([5, 9])
  expect(keys(finished, settleRecord(finished, record))).toEqual(['m5'])
})

it('counts a reply whose end arrives after a newer message was settled', () => {
  const start = { through: at(1), seen: [], unread: [] }
  const sentMore = settleRecord(chat([], { own: [at(2), at(6)], unfinished: ['m5'] }), start)
  expect(sentMore.through).toEqual(at(6))
  const ended = chat([5], { own: [at(2), at(6)] })
  expect(keys(ended, sentMore)).toEqual(['m5'])
  const settled = settleRecord(ended, sentMore)
  expect(keys(chat([], { oldest: at(1) }), settled)).toEqual(['m5'])
  expect(keys(ended, settleRecord(ended, markRead(settled, new Set(['m5']))))).toEqual([])
})

it('settles nothing while unknown older messages are still on the host', () => {
  const record = { through: at(1), seen: [], unread: [] }
  const tail = chat([40, 50], { hasOlder: true })
  expect(hasUnreadGap(tail, record)).toBe(true)
  expect(settleRecord(tail, record)).toBe(record)
  const caughtUp = chat([1, 20, 40, 50], { hasOlder: true })
  expect(keys(caughtUp, settleRecord(caughtUp, record))).toEqual(['m20', 'm40', 'm50'])
})

it('reads up to a message: also what is not loaded, and nothing after it', () => {
  const upTo = (sequence: number) => ({
    at: at(sequence),
    isLater: (message: { at: ReadOrder }) => message.at[0] > sequence
  })
  const record = settleRecord(chat([2, 4, 6, 8]), { through: at(1), seen: [], unread: [] })
  const tail = chat([6, 8], { hasOlder: true })
  expect(keys(tail, markReadUpTo(tail, record, upTo(6)))).toEqual(['m8'])

  const unknownOlder = chat([40, 50, 60], { hasOlder: true })
  const read = markReadUpTo(unknownOlder, { through: at(1), seen: [], unread: [] }, upTo(50))
  expect(hasUnreadGap(unknownOlder, read)).toBe(false)
  const all = chat([20, 40, 50, 60])
  expect(keys(all, settleRecord(all, read))).toEqual(['m60'])
})

it('reads up to a reply in a room by where it stands, not by when it ended', () => {
  const post = (id: string, createdAt: number, endedAt: number) => ({
    id,
    createdAt,
    author: { kind: 'owner' },
    turns: [{ operationId: `reply-${id}`, endedAt, reply: 'words' }]
  })
  // The first post's reply ended after the second's.
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fields the unread code reads.
  const room = [post('a', 10, 90), post('b', 20, 30), post('c', 40, 50)] as unknown as Parameters<
    typeof groupUnreadUnits
  >[0]
  const loaded = { ...groupUnreadUnits(room, { withText: [], unknownFrom: null }), hasOlder: false }
  const none = { through: at(1), seen: [], unread: [] }
  const left = (id: string): string[] => {
    const read = markReadUpTo(loaded, none, groupPlaceOf(room, id)!)
    return keys(loaded, settleRecord(loaded, read))
  }
  expect(left('reply-a')).toEqual(['reply-b', 'reply-c'])
  expect(left('reply-b')).toEqual(['reply-c'])
  expect(left('reply-c')).toEqual([])
})

it('counts what a bot said in a room before closing the app cut it off', () => {
  const turn = (operationId: string, endedAt: number, rest: object) => ({
    operationId,
    sessionId: 'bot',
    endedAt,
    ...rest
  })
  const post = (createdAt: number, turns: object[]) => ({
    id: `post-${createdAt}`,
    createdAt,
    author: { kind: 'owner' },
    turns
  })
  const cutOff = { reply: null, outcome: 'interruption' }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fields the unread code reads.
  const room = [
    post(10, [turn('said', 20, cutOff)]),
    post(30, [turn('silent', 40, cutOff)]),
    post(50, [turn('whole', 60, { reply: 'words', outcome: 'success' })])
  ] as unknown as Parameters<typeof groupUnreadUnits>[0]
  const said = {
    itemId: 'text',
    sequence: 1,
    body: { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text: 'Half a repl' }] }
  }
  const started = { itemId: 'turn', sequence: 1, body: { kind: 'turn', state: 'interrupted' } }
  const session = (isLoaded: boolean) =>
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: as above.
    new Map([
      [
        'bot',
        {
          groupTurnItems: (id: string) =>
            isLoaded ? (id === 'said' ? [started, said] : [started]) : [],
          readCurrent: isLoaded,
          hasOlder: false
        }
      ]
    ]) as unknown as Parameters<typeof groupCutOffs>[1]
  const load = (isLoaded: boolean, through: number): LoadedChat => ({
    ...groupUnreadUnits(room, groupCutOffs(room, session(isLoaded), through)),
    hasOlder: false
  })
  const start = { through: at(15), seen: [], unread: [] }

  // The bot's own chat loads later: the whole reply below must not settle past the one above it.
  const waiting = settleRecord(load(false, 15), start)
  expect(waiting.through).toEqual(at(15))
  expect(keys(load(false, 15), waiting)).toEqual(['whole'])
  const settled = settleRecord(load(true, 15), waiting)
  expect(settled.through).toEqual(at(60))
  expect(keys(load(true, 60), settled)).toEqual(['said', 'whole'])
  // One that was settled before is not waited for.
  expect(load(false, 60).openFrom).toBeNull()
})
