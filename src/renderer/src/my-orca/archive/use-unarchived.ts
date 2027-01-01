import { useMemo } from 'react'
import { chatArchiveKey, useArchived } from './archive-store'

/** The same array while nothing in it is archived. */
function useLeftIn<T>(rows: T[], keyOf: (row: T) => string): T[] {
  const archived = useArchived()
  return useMemo(() => {
    const keys = new Set(archived.map(({ key }) => key))
    return rows.some((row) => keys.has(keyOf(row)))
      ? rows.filter((row) => !keys.has(keyOf(row)))
      : rows
  }, [archived, rows, keyOf])
}

const idOf = ({ id }: { id: string }): string => id

export function useUnarchivedEntries<T extends { id: string }>(entries: T[]): T[] {
  return useLeftIn(entries, idOf)
}

export function useUnarchivedChats<T extends { chat: { chatId: string; origin: string } }>(
  botKey: string,
  views: T[]
): T[] {
  const keyOf = useMemo(
    () =>
      ({ chat }: T) =>
        chatArchiveKey(botKey, chat),
    [botKey]
  )
  return useLeftIn(views, keyOf)
}
