import type { RateLimitWindow } from '#shared/agent-usage/rate-limits/rate-limit-types'
import { validResetAt } from '#shared/agent-usage/rate-limits/rate-limit-reset-format'

const MINUTE_MS = 60_000

/** Antigravity's figure counts as 100 from 99.5 on, so that accounts are switched in time. */
export function exactUsedPercent(window: RateLimitWindow & { exactPercent?: number }): number {
  return window.exactPercent ?? window.usedPercent
}

export type RunOut =
  | { kind: 'runs-out'; at: number }
  | { kind: 'lasts'; usedAtReset: number }
  | { kind: 'unused' | 'spent' | 'no-reset-time' | 'just-started' }

/** When a cap is used up if its use goes on as it has since the window started. Counted from when the
 *  figure was fetched: it says nothing about the time after that. */
export function capRunOut(window: RateLimitWindow, fetchedAt: number): RunOut {
  const exact = exactUsedPercent(window)
  const used = Number.isFinite(exact) ? exact : 0
  const resetsAt = validResetAt(window.resetsAt)
  if (used >= 100) {
    return { kind: 'spent' }
  }
  if (used <= 0) {
    return { kind: 'unused' }
  }
  if (resetsAt === null || resetsAt <= fetchedAt || window.windowMinutes <= 0) {
    return { kind: 'no-reset-time' }
  }
  const length = window.windowMinutes * MINUTE_MS
  const startedAt = resetsAt - length
  const elapsed = fetchedAt - startedAt
  if (elapsed <= 0) {
    return { kind: 'just-started' }
  }
  const at = startedAt + (elapsed * 100) / used
  return at < resetsAt
    ? { kind: 'runs-out', at }
    : { kind: 'lasts', usedAtReset: (used * length) / elapsed }
}
