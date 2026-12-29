import { getIntlLocale } from '@/i18n/i18n'
import type { Bot } from '#shared/bot-types'
import { botItemActivityAt, type BotItem, type BotItemEvent } from '#shared/bots/items/bot-items'
import { botItemQuestionEvent } from '#shared/bots/items/bot-item-question-view'
import { matchBotSearchText } from '#shared/bots/sidebar/bot-sidebar-search'

export type NeedsYouSort = 'recent' | 'title'
export type NeedsYouRow = {
  bot: Bot
  item: BotItem
  /** It stopped needing the owner while the list was being held still. */
  gone?: true
}
/** Item uid to the question it was collapsed on. */
export type CollapsedItems = Readonly<Record<string, string>>

const KEPT_COLLAPSED = 500

export function needsYouRows(items: readonly BotItem[], botOf: (item: BotItem) => Bot) {
  return items
    .filter((item) => item.status === 'needs_you')
    .map((item): NeedsYouRow => ({ bot: botOf(item), item }))
}

export function sortNeedsYou(
  rows: readonly NeedsYouRow[],
  sort: NeedsYouSort,
  now: number
): NeedsYouRow[] {
  const recent = (left: NeedsYouRow, right: NeedsYouRow): number =>
    botItemActivityAt(right.item, now) - botItemActivityAt(left.item, now) ||
    right.item.number - left.item.number
  const titles = new Intl.Collator(getIntlLocale(), { numeric: true, sensitivity: 'base' })
  return rows.toSorted((left, right) =>
    sort === 'title'
      ? titles.compare(left.item.title, right.item.title) || recent(left, right)
      : recent(left, right)
  )
}

export function matchesNeedsYou(
  item: BotItem,
  latestComment: string | undefined,
  query: string
): boolean {
  if (!query.trim()) {
    return true
  }
  return [item.title, item.question?.text, latestComment].some(
    (text) => Boolean(text) && matchBotSearchText(text!, query) !== null
  )
}

/** While held, shown rows keep their places: gone ones stay, and new ones wait at the end. */
export function settleNeedsYou(
  shown: readonly NeedsYouRow[],
  next: readonly NeedsYouRow[],
  held: boolean
): readonly NeedsYouRow[] {
  if (!held) {
    return next
  }
  const fresh = new Map(next.map((row) => [row.item.uid, row]))
  const kept = shown.map((row): NeedsYouRow => {
    const now = fresh.get(row.item.uid)
    fresh.delete(row.item.uid)
    return now ?? (row.gone ? row : { ...row, gone: true })
  })
  return [...kept, ...fresh.values()]
}

export function sameNeedsYouRows(
  left: readonly NeedsYouRow[],
  right: readonly NeedsYouRow[]
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (row, index) =>
        row.item === right[index]!.item &&
        row.bot === right[index]!.bot &&
        row.gone === right[index]!.gone
    )
  )
}

const questionKey = (item: BotItem): string => item.question?.eventId ?? ''

/** A new question has another id, so its item opens again. */
export function isCollapsed(collapsed: CollapsedItems, item: BotItem): boolean {
  return collapsed[item.uid] === questionKey(item)
}

export function withCollapsed(
  collapsed: CollapsedItems,
  items: readonly BotItem[],
  collapse: boolean
): CollapsedItems {
  const uids = new Set(items.map((item) => item.uid))
  const others = Object.entries(collapsed).filter(([uid]) => !uids.has(uid))
  const added = collapse ? items.map((item) => [item.uid, questionKey(item)] as const) : []
  return Object.fromEntries([...others, ...added].slice(-KEPT_COLLAPSED))
}

export function latestCommentText(events: readonly BotItemEvent[]): string {
  const text = events.findLast((event) => event.kind === 'commented')?.data.text
  return typeof text === 'string' ? text : ''
}

/** The open question and every comment since, or the agent's latest comment when it asked nothing. */
export function needsYouEvents(item: BotItem, events: readonly BotItemEvent[]): BotItemEvent[] {
  const comments = events.filter((event) => event.kind === 'commented')
  const askId = item.waitingAsk ?? item.question?.eventId
  const askAt = comments.findIndex((event) => event.id === askId)
  if (askAt !== -1) {
    return comments.slice(askAt)
  }
  if (item.question) {
    return [botItemQuestionEvent(item, item.question), ...comments]
  }
  const latest = comments.findLastIndex((event) => event.actor.kind === 'bot')
  return comments.slice(latest === -1 ? -1 : latest)
}
