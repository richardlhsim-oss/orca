import { expect, it } from 'vitest'
import { capPace } from './cap-pace'
import { capRunOut } from './run-out'

const HOUR = 3_600_000
const WEEK = 7 * 24 * 60
const fetchedAt = Date.UTC(2027, 0, 1, 12)
const cap = (usedPercent: number, hoursLeft: number | null, windowMinutes = WEEK) => ({
  usedPercent,
  windowMinutes,
  resetsAt: hoursLeft === null ? null : fetchedAt + hoursLeft * HOUR,
  resetDescription: null
})

it('names the moment a weekly cap runs out before its reset', () => {
  // 68 of 168 hours gone with 80% used: 17 hours more for the last 20%.
  expect(capRunOut(cap(80, 100), fetchedAt)).toEqual({
    kind: 'runs-out',
    at: Date.UTC(2027, 0, 2, 5)
  })
})

it('does the same for a 5-hour cap', () => {
  // 2 hours gone with 50% used: 2 hours more, an hour before the reset.
  expect(capRunOut(cap(50, 3, 300), fetchedAt)).toEqual({
    kind: 'runs-out',
    at: Date.UTC(2027, 0, 1, 14)
  })
})

it('goes by the exact percentage, not the rounded one', () => {
  // Half the week gone with 50.4% used: 82 hours and 40 minutes more, not the 84 left.
  expect(capRunOut(cap(50.4, 84), fetchedAt)).toEqual({
    kind: 'runs-out',
    at: Date.UTC(2027, 0, 4, 22, 40)
  })
})

it('says used up only when nothing is left', () => {
  // Three quarters of the 5 hours gone with 99.6% used: 54 seconds more.
  const window = cap(99.6, 1.25, 300)
  const runOut = capRunOut(window, fetchedAt)
  expect(runOut.kind === 'runs-out' && Math.round((runOut.at - fetchedAt) / 1000)).toBe(54)
  expect(capPace(window, fetchedAt).tone).not.toBe('spent')
  expect(capPace(cap(100, 1.25, 300), fetchedAt).tone).toBe('spent')
  // Antigravity's own figure already says 100 here.
  const rounded = { ...cap(100, 1.25, 300), exactPercent: 99.6 }
  expect(capRunOut(rounded, fetchedAt)).toEqual(capRunOut(window, fetchedAt))
})

it('says how much is used by the reset when the cap lasts', () => {
  expect(capRunOut(cap(31, 84), fetchedAt)).toEqual({ kind: 'lasts', usedAtReset: 62 })
  expect(capRunOut(cap(40, 3, 300), fetchedAt)).toEqual({ kind: 'lasts', usedAtReset: 100 })
})

it('gives no time when there is none to give', () => {
  expect(capRunOut(cap(0, 100), fetchedAt)).toEqual({ kind: 'unused' })
  expect(capRunOut(cap(100, 100), fetchedAt)).toEqual({ kind: 'spent' })
  expect(capRunOut(cap(100, null), fetchedAt)).toEqual({ kind: 'spent' })
  expect(capRunOut(cap(40, null), fetchedAt)).toEqual({ kind: 'no-reset-time' })
  expect(capRunOut(cap(40, -1), fetchedAt)).toEqual({ kind: 'no-reset-time' })
  expect(capRunOut(cap(1, 5, 300), fetchedAt)).toEqual({ kind: 'just-started' })
})

it('counts from when the figure was fetched', () => {
  const window = cap(50, 3, 300)
  const later = capRunOut(window, fetchedAt + HOUR)
  expect(capRunOut(window, fetchedAt)).not.toEqual(later)
  expect(later).toEqual({ kind: 'lasts', usedAtReset: (50 * 5) / 3 })
})
