import type {BuienradarMeasurement} from '../types/buienradar.ts'
import {getDataSource, sourceFetch, type DataSource} from '../dataSource.ts'

export function getBuienradar(source: DataSource = getDataSource()): Promise<BuienradarMeasurement[] | null> {
  return sourceFetch<BuienradarMeasurement[]>(source, '/api/buienradar')
}

export async function fetchBuienradarSeries(source: DataSource = getDataSource()): Promise<BuienradarMeasurement[]> {
  return (await getBuienradar(source)) ?? []
}

export function syncBuienradar(source: DataSource = getDataSource()): Promise<BuienradarMeasurement | null> {
  return sourceFetch<BuienradarMeasurement>(source, '/api/buienradar', {method: 'POST'})
}
