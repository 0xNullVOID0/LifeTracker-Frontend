import {appDayStart, appTimeZone, formatDayLabel, formatTimeInZone, toIsoDateInZone} from '../dates.ts'

export function formatTickTime(value: number): string {
  return new Date(value).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })
}

// "Mon Nov 30 14:32" — date plus time, useful for tooltips in any view.
export function formatDayTime(value: number): string {
  const date = new Date(value)
  const parts = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: appTimeZone,
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? ''
  return `${part('weekday')} ${part('month')} ${part('day')} ${part('hour')}:${part('minute')}`
}

export function formatTickDate(value: string): string {
  return value.slice(5)
}

// "Mon Nov 30" — no locale commas; toLocaleDateString inserts them in some locales.
export function formatDayStamp(value: number): string {
  return formatDayLabel(toIsoDateInZone(new Date(value)))
}

// Step by calendar day to keep ticks on local midnight across DST changes.
export function localDayTicks(points: { t: number }[]): number[] {
  if (points.length === 0) return []
  const ticks: number[] = []
  const cursor = new Date(points[0].t)
  cursor.setHours(0, 0, 0, 0)
  const last = points[points.length - 1].t
  while (cursor.getTime() <= last) {
    ticks.push(cursor.getTime())
    cursor.setDate(cursor.getDate() + 1)
  }
  return ticks
}

export function sensorTimeAxis(points: { t: number }[], multiDay: boolean) {
  const ticks: number[] = []
  if (multiDay && points.length > 0) {
    const first = toIsoDateInZone(new Date(points[0].t))
    const last = points[points.length - 1].t
    for (let day = 0, t = appDayStart(first); t <= last; t = appDayStart(first, ++day)) ticks.push(t)
  }
  const dayLabel = (value: number) => new Date(value).toLocaleDateString(undefined, {
    weekday: 'short', day: 'numeric', month: 'numeric', timeZone: appTimeZone,
  })
  return {
    ticks: multiDay ? ticks : undefined,
    tickFormatter: (value: number) => multiDay ? dayLabel(value) : formatTimeInZone(value),
    labelFormatter: (value: number) => multiDay ? `${dayLabel(value)} ${formatTimeInZone(value)}` : formatTimeInZone(value),
  }
}
