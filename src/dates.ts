export function todayLocal(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function parseDateParam(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  // No future dates: clamp a hand-edited ?date= (or any route date) to today so it can't point past now.
  return clampDate(value)
}

export function clampDate(iso: string): string {
  return iso > todayLocal() ? todayLocal() : iso
}

export function dateQuery(date: string): string {
  return `?date=${encodeURIComponent(date)}`
}

export function fromIsoDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function toIsoDate(value: Date): string {
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${value.getFullYear()}-${month}-${day}`
}

export function addDays(iso: string, days: number): string {
  const next = fromIsoDate(iso)
  next.setDate(next.getDate() + days)
  return toIsoDate(next)
}

export function addMonths(iso: string, months: number): string {
  const next = fromIsoDate(iso)
  next.setDate(1)
  next.setMonth(next.getMonth() + months)
  return toIsoDate(next)
}

// Browser-local midnight of an ISO date (optionally shifted by calendar days), as a UTC instant.
export function localDayStart(iso: string, add = 0): number {
  const date = fromIsoDate(iso)
  date.setDate(date.getDate() + add)
  return date.getTime()
}

export function isoWeek(iso: string): number {
  const date = fromIsoDate(iso)
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNr = (target.getUTCDay() + 6) % 7
  target.setUTCDate(target.getUTCDate() - dayNr + 3) // Thursday of the week decides the ISO year
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 1))
  if (firstThursday.getUTCDay() !== 4) {
    firstThursday.setUTCMonth(0, 1 + ((4 - firstThursday.getUTCDay() + 7) % 7))
  }
  return 1 + Math.ceil((target.getTime() - firstThursday.getTime()) / 604800000)
}

export function startOfWeek(iso: string): string {
  const date = fromIsoDate(iso)
  const weekday = date.getDay()
  const offset = weekday === 0 ? -6 : 1 - weekday
  date.setDate(date.getDate() + offset)
  return toIsoDate(date)
}

export function startOfMonth(iso: string): string {
  const date = fromIsoDate(iso)
  date.setDate(1)
  return toIsoDate(date)
}

export function datesInRange(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addDays(start, index))
}

export function formatSeconds(total: number): string {
  const sign = total < 0 ? '-' : ''
  const abs = Math.abs(Math.round(total))
  const hours = Math.floor(abs / 3600)
  const minutes = Math.floor((abs % 3600) / 60)
  return `${sign}${hours}h ${String(minutes).padStart(2, '0')}m`
}

export function formatMs(ms: number): string {
  return formatSeconds(Math.floor(ms / 1000))
}

export type DateSeparator = '-' | '/'

export function formatNumericDate(iso: string, separator: DateSeparator = '-', order: 'iso' | 'us' | 'dmy' | 'short' = 'iso'): string {
  const [year, month, day] = iso.split('-')
  if (!year || !month || !day) return iso
  if (order === 'short') return [month, day].join(separator)
  if (order === 'dmy') return [day, month, year].join(separator)
  return (order === 'us' ? [month, day, year] : [year, month, day]).join(separator)
}

export function formatLocalTimestamp(value: string | Date, separator: DateSeparator, order: 'iso' | 'dmy' = 'iso'): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return `${formatNumericDate(toIsoDate(date), separator, order)} ${date.toLocaleTimeString(undefined, {hourCycle: 'h23'})}`
}

// Compact "Sep 7" header form.
export function formatMonthDay(iso: string): string {
  return formatMonthDayDate(fromIsoDate(iso))
}

export function formatMonthDayDate(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: appTimeZone })
}

// "Mon Nov 30" with no locale commas; toLocaleDateString inserts commas like
// "Mon, Nov 30" in some locales. Canonical implementation here so both pages
// and gap notices share one date label format.
export function formatDayLabel(iso: string): string {
  const date = fromIsoDate(iso)
  const parts = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: appTimeZone,
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? ''
  return `${part('weekday')} ${part('month')} ${part('day')}`
}

export const appTimeZone = 'Europe/Amsterdam'
const appOffset = new Intl.DateTimeFormat('en', { timeZone: appTimeZone, timeZoneName: 'longOffset' })
const appDate = new Intl.DateTimeFormat('en-CA', { timeZone: appTimeZone, year: 'numeric', month: '2-digit', day: '2-digit' })

export function appDayStart(iso: string, add = 0): number {
  const day = new Date(`${iso}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + add)
  const midnight = day.getTime()
  if (!Number.isFinite(midnight)) return midnight

  const offsetAt = (instant: number) => {
    const offset = appOffset.formatToParts(instant).find((part) => part.type === 'timeZoneName')?.value
    const match = /^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(offset ?? '')
    if (!match) return 0
    const seconds = Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4] ?? 0)
    return (match[1] === '-' ? -1 : 1) * seconds * 1000
  }

  // Resolve the offset at Amsterdam midnight, not at midnight UTC.
  return midnight - offsetAt(midnight - offsetAt(midnight))
}

export function formatTimeInZone(value: Date | number, timeZone = appTimeZone): string {
  return new Date(value).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  })
}

export function toIsoDateInZone(value: Date, timeZone = appTimeZone): string {
  if (timeZone === appTimeZone) return appDate.format(value)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value)
}

