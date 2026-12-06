import {cachedSlice} from './dataCache.ts'
import {toIsoDateInZone} from './dates.ts'
import type {BuienradarMeasurement} from './types/buienradar.ts'
import type {RoomClimateMeasurement} from './types/climate.ts'

export function climateDay(rows: RoomClimateMeasurement[], date: string): RoomClimateMeasurement[] {
  return cachedSlice(rows, `climate-day:${date}`, () =>
    rows.filter((row) => toIsoDateInZone(new Date(row.timestamp)) === date),
  )
}

export function buienradarDay(rows: BuienradarMeasurement[], date: string): BuienradarMeasurement[] {
  return cachedSlice(rows, `buienradar-day:${date}`, () =>
    rows.filter((row) => toIsoDateInZone(new Date(row.timestamp)) === date),
  )
}

export function buienradarRange(rows: BuienradarMeasurement[], dates: string[]): BuienradarMeasurement[] {
  const first = dates[0] ?? ''
  const last = dates[dates.length - 1] ?? ''
  return cachedSlice(rows, `buienradar-range:${first}:${last}`, () => {
    const wanted = new Set(dates)
    return rows.filter((row) => wanted.has(toIsoDateInZone(new Date(row.timestamp))))
  })
}
