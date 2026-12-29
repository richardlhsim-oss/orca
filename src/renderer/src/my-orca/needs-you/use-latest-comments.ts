import { useEffect, useMemo, useState } from 'react'
import { showBotItem } from '@/components/bots/items/list/use-bot-items'
import { latestCommentText, type NeedsYouRow } from './needs-you-list'

const READS_AT_ONCE = 2

/** An item's latest comment as of its last event; empty when it could not be read. */
type ReadComment = { lastEventId: string; text: string }

async function readComment({ bot, item }: NeedsYouRow): Promise<[string, ReadComment]> {
  const text = await showBotItem(bot, item.uid, { newest: true }).then(
    (page) => latestCommentText(page.events),
    () => ''
  )
  return [item.uid, { lastEventId: item.lastEventId, text }]
}

/** List rows carry no comments, so a search reads the ones it has not seen. */
export function useLatestComments(
  rows: readonly NeedsYouRow[],
  enabled: boolean
): { textOf: (uid: string) => string | undefined; reading: boolean } {
  const [read, setRead] = useState<ReadonlyMap<string, ReadComment>>(new Map())
  const missing = useMemo(
    () =>
      enabled
        ? rows.filter(({ item }) => read.get(item.uid)?.lastEventId !== item.lastEventId)
        : [],
    [rows, enabled, read]
  )
  useEffect(() => {
    if (missing.length === 0) {
      return
    }
    let live = true
    void Promise.all(missing.slice(0, READS_AT_ONCE).map(readComment)).then((comments) => {
      if (live) {
        setRead((previous) => new Map([...previous, ...comments]))
      }
    })
    return () => {
      live = false
    }
  }, [missing])
  return { textOf: (uid) => read.get(uid)?.text, reading: missing.length > 0 }
}
