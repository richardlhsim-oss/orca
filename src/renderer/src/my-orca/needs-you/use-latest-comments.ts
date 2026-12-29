import { useEffect, useState } from 'react'
import { showBotItem } from '@/components/bots/items/list/use-bot-items'
import { latestCommentText, type NeedsYouRow } from './needs-you-list'

const READS_AT_ONCE = 2
/** Item uid to its latest comment, as of the item's last event. */
const read = new Map<string, { lastEventId: string; text: string }>()

/** List rows carry no comments, so a search reads the ones it has not seen. */
export function useLatestComments(
  rows: readonly NeedsYouRow[],
  enabled: boolean
): { textOf: (uid: string) => string | undefined; reading: boolean } {
  const [, setReads] = useState(0)
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set())
  const missing = enabled
    ? rows.filter(
        ({ item }) =>
          read.get(item.uid)?.lastEventId !== item.lastEventId &&
          !failed.has(`${item.uid}:${item.lastEventId}`)
      )
    : []
  const missingKey = missing.map(({ item }) => `${item.uid}:${item.lastEventId}`).join(' ')
  useEffect(() => {
    let live = true
    const queue = [...missing]
    const readNext = async (): Promise<void> => {
      for (let row = queue.shift(); row && live; row = queue.shift()) {
        const { bot, item } = row
        try {
          const page = await showBotItem(bot, item.uid, { newest: true })
          read.set(item.uid, {
            lastEventId: item.lastEventId,
            text: latestCommentText(page.events)
          })
          if (live) {
            setReads((count) => count + 1)
          }
        } catch {
          if (live) {
            setFailed((keys) => new Set(keys).add(`${item.uid}:${item.lastEventId}`))
          }
        }
      }
    }
    for (let reader = 0; reader < READS_AT_ONCE; reader += 1) {
      void readNext()
    }
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `missingKey` stands for `missing`.
  }, [missingKey])
  return { textOf: (uid) => read.get(uid)?.text, reading: missing.length > 0 }
}
