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

// Local midnight of an ISO date (optionally shifted by days), as a UTC instant
// Used to build start/end range queries whose boundaries are calendar days in the app time zone, not UTC days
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

export const appTimeZone = 'Europe/Amsterdam'

export function formatTimeInZone(value: Date | number, timeZone = appTimeZone): string {
  return new Date(value).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  })
}

export function toIsoDateInZone(value: Date, timeZone = appTimeZone): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value)
}

