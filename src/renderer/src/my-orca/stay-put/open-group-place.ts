import { isPlainRecord } from '#shared/validation/plain-record'
import { saveStorageSoon } from '../storage/save-storage-soon'
import type { GroupReturn } from './use-group-return'

const PREFIX = 'my-orca.open-group:'
const SAVE_AFTER_MS = 200
const timers = new Map<string, number>()

/** The place in a room that is on screen, so that closing the app inside it comes back to the line. */
export const openGroupPlace = {
  load: (room: string): GroupReturn | undefined => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(PREFIX + room) ?? 'null')
      return isPlainRecord(value) &&
        typeof value.row === 'string' &&
        typeof value.offsetInRow === 'number'
        ? { row: value.row, offsetInRow: value.offsetInRow }
        : undefined
    } catch {
      return undefined
    }
  },
  saveSoon: (room: string, { row, offsetInRow }: GroupReturn): void => {
    window.clearTimeout(timers.get(room))
    timers.set(
      room,
      window.setTimeout(() => {
        try {
          localStorage.setItem(PREFIX + room, JSON.stringify({ row, offsetInRow }))
          saveStorageSoon()
        } catch {
          // A full storage only costs the place after a restart.
        }
      }, SAVE_AFTER_MS)
    )
  },
  leave: (room: string): void => {
    window.clearTimeout(timers.get(room))
    timers.delete(room)
    localStorage.removeItem(PREFIX + room)
  }
}
