import type {BuienradarMeasurement} from '../types/buienradar.ts'
import {getDataSource, sourceFetch, type DataSource} from '../dataSource.ts'

export function getBuienradar(source: DataSource = getDataSource()): Promise<BuienradarMeasurement[] | null> {
  return sourceFetch<BuienradarMeasurement[]>(source, '/api/buienradar')
}

export async function fetchBuienradarSeries(source: DataSource = getDataSource()): Promise<BuienradarMeasurement[]> {
  return (await getBuienradar(source)) ?? []
}

export async function fetchBuienradarDay(start: number, end: number, source: DataSource): Promise<BuienradarMeasurement[]> {
  const query = new URLSearchParams({start: new Date(start).toISOString(), end: new Date(end - 1).toISOString()})
  return (await sourceFetch<BuienradarMeasurement[]>(source, `/api/buienradar?${query}`)) ?? []
}

export function syncBuienradar(source: DataSource = getDataSource()): Promise<BuienradarMeasurement | null> {
  return sourceFetch<BuienradarMeasurement>(source, '/api/buienradar', {method: 'POST'})
}
