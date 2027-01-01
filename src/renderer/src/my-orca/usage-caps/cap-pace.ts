import type {
  ProviderRateLimits,
  RateLimitWindow
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { isGroupedUsagePool } from '#shared/agent-usage/display/grouped-usage-pool'
import { clampUsedPercent } from '#shared/agent-usage/display/usage-percentage-display'
import { validResetAt } from '#shared/agent-usage/rate-limits/rate-limit-reset-format'
import { exactUsedPercent } from './run-out'

const DAY_MINUTES = 24 * 60
const HOUR_MINUTES = 60
const MINUTE_MS = 60_000

/** Two caps that belong together: the weekly one on top, the 5-hour one below. */
export type CapPair = {
  group?: string
  long: RateLimitWindow | null
  short: RateLimitWindow | null
}

/** The caps drawn as rows; empty for a provider that has neither kind. */
export function capPairs(p: ProviderRateLimits): CapPair[] {
  if (!p.buckets?.length) {
    return p.weekly || p.session ? [{ long: p.weekly, short: p.session }] : []
  }
  const pairs = new Map<string, CapPair>()
  for (const bucket of p.buckets) {
    if (!isGroupedUsagePool(bucket) || bucket.windowMinutes <= 0) {
      continue
    }
    const pair = pairs.get(bucket.group) ?? { group: bucket.group, long: null, short: null }
    pairs.set(bucket.group, pair)
    if (bucket.windowMinutes >= DAY_MINUTES) {
      pair.long ??= bucket
    } else {
      pair.short ??= bucket
    }
  }
  return [...pairs.values()]
}

/** One pair for a provider with several groups: for each row the group that has used the most. */
export function tightestCaps(pairs: readonly CapPair[]): CapPair {
  const tightest = (windows: readonly (RateLimitWindow | null)[]): RateLimitWindow | null =>
    windows.reduce(
      (most, window) =>
        !most || (window && window.usedPercent > most.usedPercent) ? window : most,
      null
    )
  return {
    long: tightest(pairs.map(({ long }) => long)),
    short: tightest(pairs.map(({ short }) => short))
  }
}

export type CapPace = {
  tone: 'within' | 'above' | 'double' | 'spent' | 'unknown'
  /** The day or hour the window is in; null when its reset time is not known. */
  step: { number: number; total: number; isDay: boolean } | null
}

/** Compares what is used with an even share for every day (or hour) of the window that has started. */
export function capPace(window: RateLimitWindow, now: number): CapPace {
  const used = clampUsedPercent(window.usedPercent)
  const resetsAt = validResetAt(window.resetsAt)
  const isDay = window.windowMinutes >= DAY_MINUTES
  const stepMinutes = isDay ? DAY_MINUTES : HOUR_MINUTES
  const total = Math.ceil(window.windowMinutes / stepMinutes)
  let step: CapPace['step'] = null
  if (resetsAt !== null && resetsAt > now && total > 0) {
    const left = (resetsAt - now) / MINUTE_MS
    const started = Math.floor((window.windowMinutes - left) / stepMinutes) + 1
    step = { number: Math.min(total, Math.max(1, started)), total, isDay }
  }
  if (exactUsedPercent(window) >= 100) {
    return { tone: 'spent', step }
  }
  if (!step) {
    return { tone: 'unknown', step }
  }
  const allowed = 100 * step.number
  if (used * total <= allowed) {
    return { tone: 'within', step }
  }
  return { tone: used * total <= 2 * allowed ? 'above' : 'double', step }
}
