import type {
  ProviderRateLimits,
  RateLimitWindow
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import { formatPoolGroupLabel } from '#shared/agent-usage/display/grouped-usage-pool'
import {
  getDisplayedUsagePercentage,
  type UsagePercentageDisplay
} from '#shared/agent-usage/display/usage-percentage-display'
import { getProviderDisplayName } from '#shared/agent-usage/display/usage-provider-windows'
import { validResetAt } from '#shared/agent-usage/rate-limits/rate-limit-reset-format'
import {
  formatCompactResetDuration,
  formatWindowLabel
} from '@/components/status-bar/usage/rate-limit-window-localized-label'
import {
  formatBareUsagePercentage,
  formatUsagePercentageLabel
} from '@/components/status-bar/usage/usage-percentage-label'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { capPace, tightestCaps, type CapPace, type CapPair } from './cap-pace'
import { capRunOut } from './run-out'

const WEEK_MINUTES = 7 * 24 * 60

const RED = 'bg-red-500/45 dark:bg-red-600/60'
/** See-through, so the text over them keeps its contrast in both themes. */
const FILL: Record<CapPace['tone'], string> = {
  within: 'bg-emerald-500/45 dark:bg-emerald-600/55',
  above: 'bg-amber-400/60 dark:bg-amber-600/55',
  double: RED,
  spent: RED,
  unknown: 'bg-muted-foreground/35'
}

function CapRow({
  window,
  display,
  now
}: {
  window: RateLimitWindow
  display: UsagePercentageDisplay
  now: number
}): React.JSX.Element {
  const t = useTranslate()
  const resetsAt = validResetAt(window.resetsAt)
  const label = formatWindowLabel(window.windowMinutes)
  const left = resetsAt !== null && resetsAt > now ? resetsAt - now : null
  const parts = [formatBareUsagePercentage(window.usedPercent, display, t)]
  if (left !== null) {
    parts.push(formatCompactResetDuration(left, t))
  }
  // A 5-hour cap needs its name only when there is no time to tell it by.
  if (left === null || window.windowMinutes >= WEEK_MINUTES) {
    parts.push(label)
  }
  return (
    <span className="relative flex h-[11px] items-center overflow-clip rounded-xs bg-foreground/10 px-1 text-3xs leading-none text-foreground tabular-nums">
      <span
        aria-hidden
        className={cn('absolute inset-y-0 left-0', FILL[capPace(window, now).tone])}
        style={{ width: `${getDisplayedUsagePercentage(window.usedPercent, display)}%` }}
      />
      <span className="relative">{parts.join(' ')}</span>
    </span>
  )
}

/** A provider's caps as two small rows whose background is the progress bar. */
export function UsageCapRows({
  pairs,
  display,
  now
}: {
  pairs: readonly CapPair[]
  display: UsagePercentageDisplay
  now: number
}): React.JSX.Element {
  const { long, short } = tightestCaps(pairs)
  return (
    <span className="inline-flex flex-col gap-px">
      {long ? <CapRow window={long} display={display} now={now} /> : null}
      {short ? <CapRow window={short} display={display} now={now} /> : null}
    </span>
  )
}

function paceReason({ tone, step }: CapPace, t: Translate): string {
  if (tone === 'spent') {
    return t('myOrca.usageCaps.spent', 'Red: used up')
  }
  if (!step) {
    return t('myOrca.usageCaps.unknown', 'Grey: reset time not known')
  }
  const values = {
    allowed: String(Math.round((100 * step.number) / step.total)),
    step: step.isDay
      ? t('myOrca.usageCaps.day', 'day {{number}} of {{total}}', {
          number: String(step.number),
          total: String(step.total)
        })
      : t('myOrca.usageCaps.hour', 'hour {{number}} of {{total}}', {
          number: String(step.number),
          total: String(step.total)
        })
  }
  if (tone === 'within') {
    return t('myOrca.usageCaps.within', 'Green: within the {{allowed}}% for {{step}}', values)
  }
  return tone === 'above'
    ? t('myOrca.usageCaps.above', 'Amber: above the {{allowed}}% for {{step}}', values)
    : t('myOrca.usageCaps.double', 'Red: more than double the {{allowed}}% for {{step}}', values)
}

/** What the rows leave out: names, exact reset times, further caps and the reason for each colour. */
export function usageCapsTitle(
  p: ProviderRateLimits,
  pairs: readonly CapPair[],
  {
    display,
    t,
    formatTime,
    now
  }: {
    display: UsagePercentageDisplay
    t: Translate
    formatTime: (date: Date) => string
    now: number
  }
): string {
  const describe = (name: string, window: RateLimitWindow): string => {
    const usage = formatUsagePercentageLabel(window.usedPercent, display, t)
    const resetsAt = validResetAt(window.resetsAt)
    return resetsAt !== null && resetsAt > now
      ? t('myOrca.usageCaps.capResets', '{{name}}: {{usage}}, resets {{time}}', {
          name,
          usage,
          time: formatTime(new Date(resetsAt))
        })
      : t('myOrca.usageCaps.cap', '{{name}}: {{usage}}', { name, usage })
  }
  const runOutLine = (window: RateLimitWindow): string => {
    const runOut = capRunOut(window, p.updatedAt)
    switch (runOut.kind) {
      case 'runs-out':
        return runOut.at > now
          ? t('myOrca.usageCaps.runsOut', 'At this rate, runs out {{time}}', {
              time: formatTime(new Date(runOut.at))
            })
          : t('myOrca.usageCaps.ranOut', 'At this rate, it has run out since the last update')
      case 'lasts':
        return t(
          'myOrca.usageCaps.lasts',
          'At this rate, lasts until it resets (about {{percent}}% used by then)',
          { percent: String(Math.round(runOut.usedAtReset)) }
        )
      case 'unused':
        return t('myOrca.usageCaps.unused', 'Nothing used yet, so there is no rate to go by')
      case 'spent':
        return t('myOrca.usageCaps.spentAlready', 'Already used up')
      case 'just-started':
        return t('myOrca.usageCaps.justStarted', 'Just started, so there is no rate to go by yet')
      case 'no-reset-time':
        return t(
          'myOrca.usageCaps.noResetTime',
          'Cannot tell when it runs out: reset time not known'
        )
    }
  }
  const capName = (window: RateLimitWindow): string =>
    window.windowMinutes === WEEK_MINUTES
      ? t('myOrca.usageCaps.weekly', 'Weekly')
      : formatWindowLabel(window.windowMinutes)
  const lines = [getProviderDisplayName(p.provider)]
  for (const { group, long, short } of pairs) {
    if (group) {
      lines.push('', formatPoolGroupLabel(group, p.buckets ?? []))
    }
    for (const window of [long, short]) {
      if (window) {
        lines.push(
          describe(capName(window), window),
          paceReason(capPace(window, now), t),
          runOutLine(window)
        )
      }
    }
  }
  if (p.monthly) {
    lines.push(describe(capName(p.monthly), p.monthly))
  }
  return lines.join('\n')
}
