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
