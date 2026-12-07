import {appTimeZone, todayLocal} from './dates.ts'

const MIN_GAP_MS = 10 * 60 * 1000

export type DataCoverage = {
  fraction: number
  missingMs: number
  count: number
  largest: { start: number; end: number; ms: number } | null
}

export function timestampsOf(rows: { timestamp: string }[]): number[] {
  return rows
    .map((row) => new Date(row.timestamp).getTime())
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b)
}

// Normal sample spacing for a series 3x the median interior gap, floored at 10 minutes so a single missing sample never counts as an outage
function gapLimit(timestamps: number[]): number {
  if (timestamps.length < 3) return MIN_GAP_MS
  const gaps: number[] = []
  for (let i = 1; i < timestamps.length; i++) {
    const gap = timestamps[i] - timestamps[i - 1]
    if (gap > 0) gaps.push(gap)
  }
  if (gaps.length === 0) return MIN_GAP_MS
  gaps.sort((a, b) => a - b)
  const median = gaps[Math.floor(gaps.length / 2)]
  return Math.max(median * 3, MIN_GAP_MS)
}

// Coverage of [windowStart, windowEnd] by the given sample timestamps. Unlike a simple in between scan 
// this also counts leading and trailing outages (sample window ends before the period does), which is the usual "sensor died/offline" case
export function analyzeCoverage(timestamps: number[], windowStart: number, windowEnd: number): DataCoverage {
  const window = Math.max(0, windowEnd - windowStart)
  if (window === 0) return { fraction: 1, missingMs: 0, count: 0, largest: null }
  if (timestamps.length === 0) {
    return { fraction: 0, missingMs: window, count: 1, largest: { start: windowStart, end: windowEnd, ms: window } }
  }

  const limit = gapLimit(timestamps)
  let missingMs = 0
  let count = 0
  let largest: DataCoverage['largest'] = null

  const consider = (start: number, end: number) => {
    const ms = end - start
    if (ms <= limit) return
    missingMs += ms
    count += 1
    if (!largest || ms > largest.ms) largest = { start, end, ms }
  }

  consider(windowStart, timestamps[0])
  for (let i = 1; i < timestamps.length; i++) consider(timestamps[i - 1], timestamps[i])
  consider(timestamps[timestamps.length - 1], windowEnd)

  missingMs = Math.min(missingMs, window)
  return { fraction: 1 - missingMs / window, missingMs, count, largest }
}

export function coveragePercent(coverage: DataCoverage): number {
  return Math.round(coverage.fraction * 100)
}

// "Mon Nov 30" weekday, month, day in that order with no locale commas, toLocaleDateString inserts commas like "Mon, Nov 30" in some locales
export function formatDayLabel(value: Date | number): string {
  const date = value instanceof Date ? value : new Date(value)
  const parts = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: appTimeZone,
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? ''
  return `${part('weekday')} ${part('month')} ${part('day')}`
}

export function formatGapStamp(ms: number): string {
  const date = new Date(ms)
  const time = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: appTimeZone,
  }).format(date)
  return `${formatDayLabel(date)} ${time}`
}

// Per-day counterpart of analyzeCoverage for summary data (Garmin sleep,
// heart-rate, stress): dates in the range that are missing a record. Days after
// today are ignored so a future-looking week/month isn't flagged as incomplete.
export function missingDates(
  dates: string[],
  has: (date: string) => boolean,
): { missing: string[]; considered: number } {
  const today = todayLocal()
  const considered = dates.filter((date) => date <= today)
  return { missing: considered.filter((date) => !has(date)), considered: considered.length }
}
