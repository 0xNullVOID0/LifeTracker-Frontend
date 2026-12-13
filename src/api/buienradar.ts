import type {BuienradarMeasurement} from '../types/buienradar.ts'
import {getDataSource, sourceFetch, type DataSource} from '../dataSource.ts'

export function getBuienradar(source: DataSource = getDataSource()): Promise<BuienradarMeasurement[] | null> {
  return sourceFetch<BuienradarMeasurement[]>(source, '/api/buienradar')
}

export async function fetchBuienradarSeries(source: DataSource = getDataSource()): Promise<BuienradarMeasurement[]> {
  return (await getBuienradar(source)) ?? []
}

export async function fetchBuienradarRange(start: number, end: number, source: DataSource): Promise<BuienradarMeasurement[]> {
  const query = new URLSearchParams({start: new Date(start).toISOString(), end: new Date(end - 1).toISOString()})
  const rows = await sourceFetch<BuienradarMeasurement[]>(source, `/api/buienradar?${query}`)
  return (rows ?? []).filter((row) => {
    const timestamp = Date.parse(row.timestamp)
    return timestamp >= start && timestamp < end
  })
}

export function syncBuienradar(source: DataSource = getDataSource()): Promise<BuienradarMeasurement | null> {
  return sourceFetch<BuienradarMeasurement>(source, '/api/buienradar', {method: 'POST'})
}
