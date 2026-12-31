import { expect, it } from 'vitest'
import { chatStampFormats, storedDate } from './chat-stamp'

const perth = { locale: 'en', timeZone: 'Australia/Perth' }
const at = (iso: string): Date => new Date(iso)

it('writes the day before the month, on the computer’s clock', () => {
  const afternoon = at('2026-12-31T06:05:00Z')
  expect(chatStampFormats({ ...perth, hour12: true }).short(afternoon)).toBe('Thu 31/12 2:05 pm')
  expect(chatStampFormats({ ...perth, hour12: false }).short(afternoon)).toBe('Thu 31/12 14:05')
  expect(chatStampFormats({ ...perth, locale: 'en-US', hour12: true }).full(afternoon)).toBe(
    'Thursday 31 December 2026, 2:05 pm'
  )
})

it('changes day and year at local midnight', () => {
  const formats = chatStampFormats({ ...perth, hour12: true })
  const last = at('2026-12-31T15:59:59Z')
  const first = at('2026-12-31T16:00:00Z')
  expect([formats.short(last), formats.day(last)]).toEqual(['Thu 31/12 11:59 pm', '31/12'])
  expect([formats.short(first), formats.day(first)]).toEqual(['Fri 01/01 12:00 am', '01/01'])
  expect(formats.full(first)).toBe('Friday 1 January 2027, 12:00 am')
  expect(chatStampFormats({ ...perth, hour12: false }).short(first)).toBe('Fri 01/01 00:00')
  expect([formats.dayKey(last), formats.dayKey(first)]).toEqual(['31/12/2026', '01/01/2027'])
})

it('has no date for a message without a stored time', () => {
  expect([null, undefined, 0, Number.NaN].map(storedDate)).toEqual([null, null, null, null])
})
