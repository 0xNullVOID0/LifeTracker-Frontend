import type {AwakeWindow, DailyHeartRate, DailySleep, DailyStress, GarminDay} from '../types/garmin.ts'
import {apiFetch} from './client.ts'

export function getDailyStress(date?: string): Promise<DailyStress | null> {
  const query = date ? `?date=${encodeURIComponent(date)}` : ''
  return apiFetch<DailyStress>(`/api/garmin/stress${query}`)
}

export function getDailyHeartRate(date?: string): Promise<DailyHeartRate | null> {
  const query = date ? `?date=${encodeURIComponent(date)}` : ''
  return apiFetch<DailyHeartRate>(`/api/garmin/heartrate${query}`)
}

export function getDailySleep(date?: string): Promise<DailySleep | null> {
  const query = date ? `?date=${encodeURIComponent(date)}` : ''
  return apiFetch<DailySleep>(`/api/garmin/sleep${query}`)
}

export function getAwakeWindow(date?: string): Promise<AwakeWindow | null> {
  const query = date ? `?date=${encodeURIComponent(date)}` : ''
  return apiFetch<AwakeWindow>(`/api/garmin/sleep/awake-window${query}`)
}

export function getGarminDays(): Promise<GarminDay[] | null> {
  return apiFetch<GarminDay[]>('/api/garmin/all')
}

export type BackfillResult = {
  synced: number
  empty: number
  stoppedAt: string | null
  error: string | null
}

export function syncGarminRange(start: string, end: string, signal?: AbortSignal): Promise<BackfillResult | null> {
  return apiFetch<BackfillResult>(
    `/api/garmin/sync/range?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`,
    {method: 'POST', signal},
  )
}

export type GarminBackfillJob = {
  id: string
  start: string
  end: string
  status: 'queued' | 'running' | 'cooldown' | 'completed' | 'failed'
  synced: number
  empty: number
  nextDate: string | null
  error: string | null
}

export function startGarminBackfill(days: number, end: string) {
  const query = new URLSearchParams({days: String(days), end})
  return apiFetch<GarminBackfillJob>(`/api/garmin/sync/backfill?${query}`, {method: 'POST'})
}

export function getGarminBackfill(id: string, signal: AbortSignal) {
  return apiFetch<GarminBackfillJob>(`/api/garmin/sync/backfill/${encodeURIComponent(id)}`, {signal})
}
