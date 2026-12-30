/** When a message arrived: a journal position, or a time where the chat keeps no journal. */
export type ReadOrder = readonly [major: number, minor: number]

export type UnreadMessage = {
  /** The row drawing the message. */
  key: string
  at: ReadOrder
}

/** What a loaded stretch of a chat holds. */
export type LoadedChat = {
  /** Finished replies and reports. */
  messages: readonly UnreadMessage[]
  /** The owner's own messages. */
  own: readonly ReadOrder[]
  oldest: ReadOrder | null
  /** Where the turn still running begins: its reply is not finished, so nothing past here is settled. */
  openFrom: ReadOrder | null
  hasOlder: boolean
}

/** Everything up to `through` is read, except `unread`. Past it, only `seen` is read. */
export type ReadRecord = {
  through: ReadOrder
  seen: readonly string[]
  unread: readonly UnreadMessage[]
}

const BEFORE_EVERYTHING: ReadOrder = [-1, 0]
const MAX_SEEN = 500

export function compareReadOrder(left: ReadOrder, right: ReadOrder): number {
  return left[0] - right[0] || left[1] - right[1]
}

const isAfter = (left: ReadOrder, right: ReadOrder): boolean => compareReadOrder(left, right) > 0

function newest(positions: readonly ReadOrder[], start: ReadOrder): ReadOrder {
  return positions.reduce((latest, at) => (isAfter(at, latest) ? at : latest), start)
}

/** A chat opened for the first time: the owner's own last message proves they had read up to it.
 *  Without one, only what is loaded can be new. */
export function firstReadRecord({ own, oldest, hasOlder }: LoadedChat): ReadRecord {
  const start: ReadOrder = hasOlder && oldest ? [oldest[0], oldest[1] - 1] : BEFORE_EVERYTHING
  return { through: newest(own, start), seen: [], unread: [] }
}

/** Older messages the record does not know yet are still on the host. */
export function hasUnreadGap({ oldest, hasOlder }: LoadedChat, { through }: ReadRecord): boolean {
  return hasOlder && oldest !== null && isAfter(oldest, through)
}

/** Every unread message, oldest first, loaded or not. */
export function unreadMessages(chat: LoadedChat, record: ReadRecord): readonly UnreadMessage[] {
  const read = new Set(record.seen)
  const known = new Set(record.unread.map(({ key }) => key))
  return [
    ...record.unread,
    ...chat.messages.filter(
      ({ key, at }) => isAfter(at, record.through) && !read.has(key) && !known.has(key)
    )
  ].toSorted((left, right) => compareReadOrder(left.at, right.at))
}

/** Writes what is loaded into the record, so a message stays counted once its row is not loaded. */
export function settleRecord(chat: LoadedChat, record: ReadRecord): ReadRecord {
  if (hasUnreadGap(chat, record)) {
    return record
  }
  const isSettled = (at: ReadOrder): boolean =>
    isAfter(at, record.through) && (!chat.openFrom || isAfter(chat.openFrom, at))
  const settled = chat.messages.filter(({ at }) => isSettled(at))
  const through = newest(
    [...settled.map(({ at }) => at), ...chat.own.filter(isSettled)],
    record.through
  )
  if (compareReadOrder(through, record.through) === 0) {
    return record
  }
  const passed = new Set(settled.map(({ key }) => key))
  return {
    through,
    unread: unreadMessages({ ...chat, messages: settled }, record).map(({ key, at }) => ({
      key,
      at
    })),
    seen: record.seen.filter((key) => !passed.has(key))
  }
}

export function markRead(record: ReadRecord, keys: ReadonlySet<string>): ReadRecord {
  if (keys.size === 0) {
    return record
  }
  const unread = record.unread.filter(({ key }) => !keys.has(key))
  const known = new Set(record.unread.map(({ key }) => key))
  const seen = [...keys].filter((key) => !known.has(key) && !record.seen.includes(key))
  return { ...record, unread, seen: [...record.seen, ...seen].slice(-MAX_SEEN) }
}

export function markUnread(record: ReadRecord, message: UnreadMessage): ReadRecord {
  return {
    ...record,
    seen: record.seen.filter((key) => key !== message.key),
    unread: [...record.unread.filter(({ key }) => key !== message.key), message]
  }
}
