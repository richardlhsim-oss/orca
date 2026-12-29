/** When a message arrived: a journal position, or a time where the chat keeps no journal. */
export type ReadOrder = readonly [major: number, minor: number]

export type UnreadUnit = {
  /** The row drawing the message. */
  key: string
  at: ReadOrder
  /** The agent is still writing it, so seeing it now does not settle it. */
  growing?: boolean
}

/** What the owner has had on screen: everything up to `through`, and `seen` beyond it. */
export type ReadRecord = { through: ReadOrder; seen: readonly string[] }

export type UnreadView = {
  /** Row the "New" line sits above. */
  divider: string | null
  /** The divider's news has all been read; it stays until something newer needs one. */
  settled: boolean
  unread: readonly string[]
}

export const NOTHING_UNREAD: UnreadView = { divider: null, settled: true, unread: [] }

const BEFORE_EVERYTHING: ReadOrder = [-1, 0]
const MAX_SEEN = 500

export function compareReadOrder(left: ReadOrder, right: ReadOrder): number {
  return left[0] - right[0] || left[1] - right[1]
}

/** A chat opened for the first time: the owner's own last message proves they had read up to it. */
export function firstReadRecord(ownMessages: readonly ReadOrder[]): ReadRecord {
  return {
    through: ownMessages.reduce(
      (latest, at) => (compareReadOrder(at, latest) > 0 ? at : latest),
      BEFORE_EVERYTHING
    ),
    seen: []
  }
}

export function unreadUnits(units: readonly UnreadUnit[], record: ReadRecord): UnreadUnit[] {
  const seen = new Set(record.seen)
  return units.filter(
    (unit) => compareReadOrder(unit.at, record.through) > 0 && !seen.has(unit.key)
  )
}

/** Marks messages read. `through` moves only past messages known to be read, and never over
 *  older ones that are not loaded (`hasGap`). */
export function markRead(
  units: readonly UnreadUnit[],
  record: ReadRecord,
  onScreen: ReadonlySet<string>,
  hasGap: boolean
): ReadRecord {
  const newlyRead = unreadUnits(units, record).filter(
    (unit) => !unit.growing && onScreen.has(unit.key)
  )
  if (newlyRead.length === 0) {
    return record
  }
  const seen = [...record.seen, ...newlyRead.map((unit) => unit.key)]
  if (hasGap && seen.length <= MAX_SEEN) {
    return { through: record.through, seen }
  }
  const read = new Set(seen)
  let { through } = record
  for (const unit of units.toSorted((left, right) => compareReadOrder(left.at, right.at))) {
    if (compareReadOrder(unit.at, through) <= 0) {
      continue
    }
    if (!read.has(unit.key)) {
      break
    }
    through = unit.at
  }
  const passed = new Set(
    units.filter((unit) => compareReadOrder(unit.at, through) <= 0).map((unit) => unit.key)
  )
  return { through, seen: seen.filter((key) => !passed.has(key)).slice(-MAX_SEEN) }
}

/** One look at the chat: what is on screen becomes read, and the divider and count follow. */
export function lookAtChat({
  units,
  record,
  view,
  onScreen,
  arriving,
  hasGap
}: {
  units: readonly UnreadUnit[]
  record: ReadRecord
  view: UnreadView
  /** Messages fully seen; empty while the window or the chat is not in front. */
  onScreen: ReadonlySet<string>
  /** The owner just came back to this chat: news on screen already still gets its divider. */
  arriving: boolean
  hasGap: boolean
}): { record: ReadRecord; view: UnreadView } {
  const before = unreadUnits(units, record)
  const nextRecord = markRead(units, record, onScreen, hasGap)
  const unread = unreadUnits(units, nextRecord)
    .filter((unit) => !onScreen.has(unit.key))
    .map((unit) => unit.key)
  const { divider, settled } = view
  const news = arriving ? before.map((unit) => unit.key) : unread
  const needsDivider =
    news[0] !== undefined && (arriving || settled || !units.some((unit) => unit.key === divider))
  return {
    record: nextRecord,
    view: {
      divider: needsDivider ? news[0] : divider,
      settled: unread.length === 0,
      unread
    }
  }
}

export function sameUnreadView(left: UnreadView, right: UnreadView): boolean {
  return (
    left.divider === right.divider &&
    left.settled === right.settled &&
    left.unread.length === right.unread.length &&
    left.unread.every((key, index) => key === right.unread[index])
  )
}
