import type {RoomClimateMeasurement} from '../types/climate.ts'
import {ApiError} from './client.ts'
import {dateQuery} from '../dates.ts'
import {getDataSource, sourceFetch, type DataSource} from '../dataSource.ts'

export function getRoomClimate(source: DataSource = getDataSource()): Promise<RoomClimateMeasurement[] | null> {
  return sourceFetch<RoomClimateMeasurement[]>(source, '/api/room-climate')
}

export function getRoomClimateByDay(date: string, source: DataSource = getDataSource()): Promise<RoomClimateMeasurement[] | null> {
  return sourceFetch<RoomClimateMeasurement[]>(source, `/api/room-climate/day${dateQuery(date)}`)
}

// Range query reuses the backend's existing ?start=&end= support
// Both are UTC instants, for calendar ranges the caller serializes Amsterdam day boundaries
export function getRoomClimateRange(startIso: string, endIso: string, source: DataSource = getDataSource()): Promise<RoomClimateMeasurement[] | null> {
  return sourceFetch<RoomClimateMeasurement[]>(
    source,
    `/api/room-climate?start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}`,
  )
}

export async function fetchRoomClimate(source: DataSource = getDataSource()): Promise<RoomClimateMeasurement[]> {
  try {
    return (await getRoomClimate(source)) ?? []
  } catch (caught) {
    if (caught instanceof ApiError && (caught.status === 404 || caught.status === 405)) return []
    throw caught
  }
}

export async function fetchRoomClimateDay(date: string, source: DataSource = getDataSource()): Promise<RoomClimateMeasurement[]> {
  try {
    return (await getRoomClimateByDay(date, source)) ?? []
  } catch (caught) {
    if (caught instanceof ApiError && (caught.status === 404 || caught.status === 405)) return []
    throw caught
  }
}

export async function fetchRoomClimateRange(startIso: string, endIso: string, source: DataSource = getDataSource()): Promise<RoomClimateMeasurement[]> {
  try {
    return (await getRoomClimateRange(startIso, endIso, source)) ?? []
  } catch (caught) {
    if (caught instanceof ApiError && (caught.status === 404 || caught.status === 405)) return []
    throw caught
  }
}
