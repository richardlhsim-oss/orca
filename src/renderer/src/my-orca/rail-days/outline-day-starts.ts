import type {
  AgentSessionConversationOutline,
  AgentSessionConversationOutlineEntry
} from '#shared/agent-session/view/messages/agent-session-conversation-outline'

type ListedEntry = AgentSessionConversationOutlineEntry & { dayStartOnly?: true }

const NO_PREVIEW = { preview: '', imageCount: 0, dayStartOnly: true } as const

/** The outline's messages, with the first of each day that starts with another agent's. */
export function outlineWithDayStarts({
  entries,
  dayStarts = []
}: Pick<AgentSessionConversationOutline, 'entries' | 'dayStarts'>): readonly ListedEntry[] {
  const listed = new Set(entries.map(({ itemId }) => itemId))
  const added = dayStarts.filter(({ itemId }) => !listed.has(itemId))
  return added.length === 0
    ? entries
    : [...entries, ...added.map((start) => ({ ...start, ...NO_PREVIEW }))].toSorted(
        (left, right) => left.sequence - right.sequence
      )
}
