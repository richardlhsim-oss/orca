export type ChatStampOptions = {
  locale?: string
  timeZone?: string
  /** The computer's clock setting; unset follows the language. */
  hour12?: boolean
}

type ChatStampFormats = {
  short: (date: Date) => string
  full: (date: Date) => string
  day: (date: Date) => string
  dated: (date: Date) => string
  /** Tells days apart, across years too. */
  dayKey: (date: Date) => string
}

function createChatStampFormats({ locale, timeZone, hour12 }: ChatStampOptions): ChatStampFormats {
  const zone = timeZone ? { timeZone } : {}
  const twelve =
    hour12 ?? new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hour12 === true
  const clock = new Intl.DateTimeFormat(locale, {
    ...zone,
    minute: '2-digit',
    ...(twelve ? { hour: 'numeric', hour12: true } : { hour: '2-digit', hourCycle: 'h23' })
  })
  const weekday = new Intl.DateTimeFormat(locale, { ...zone, weekday: 'short' })
  const digits = new Intl.DateTimeFormat('en-GB', { ...zone, day: '2-digit', month: '2-digit' })
  const withYear = new Intl.DateTimeFormat('en-GB', { ...zone, dateStyle: 'short' })
  const isEnglish = locale === undefined || /^en\b/i.test(locale)
  const fullDay = new Intl.DateTimeFormat(locale, { ...zone, dateStyle: 'full' })
  const longWeekday = new Intl.DateTimeFormat('en-GB', { ...zone, weekday: 'long' })
  const longDay = new Intl.DateTimeFormat('en-GB', { ...zone, dateStyle: 'long' })
  // American English puts the month first, which this chat never does.
  const long = (date: Date): string =>
    isEnglish ? `${longWeekday.format(date)} ${longDay.format(date)}` : fullDay.format(date)
  const time = (date: Date): string =>
    clock
      .format(date)
      .replace(/\s/g, ' ')
      .replace(/\b[AP]M\b/, (half) => half.toLowerCase())
  const day = (date: Date): string => digits.format(date)
  return {
    short: (date) => `${weekday.format(date)} ${day(date)} ${time(date)}`,
    full: (date) => `${long(date)}, ${time(date)}`,
    day,
    dated: (date) => `${weekday.format(date)} ${withYear.format(date)}`,
    dayKey: (date) => withYear.format(date)
  }
}

let cached: { key: string; formats: ChatStampFormats } | undefined

/** How chats write a time: "Thu 31/12 2:05 pm", in full "Thursday 31 December 2026, 2:05 pm", or
 *  only the day, "31/12". */
export function chatStampFormats(options: ChatStampOptions): ChatStampFormats {
  const key = `${options.locale}|${options.timeZone}|${options.hour12}`
  if (cached?.key !== key) {
    let formats: ChatStampFormats
    try {
      formats = createChatStampFormats(options)
    } catch (error) {
      // A computer with broken time zone data can name one Intl refuses.
      if (!(error instanceof RangeError) || !options.timeZone) {
        throw error
      }
      formats = createChatStampFormats({ ...options, timeZone: undefined })
    }
    cached = { key, formats }
  }
  return cached.formats
}

/** The stored time as a date; null for a message that has none. */
export function storedDate(timestamp: number | null | undefined): Date | null {
  if (timestamp == null || timestamp <= 0) {
    return null
  }
  const date = new Date(timestamp)
  return Number.isNaN(date.getTime()) ? null : date
}
