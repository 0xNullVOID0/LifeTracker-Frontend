import {useSyncExternalStore} from 'react'
import {apiFetch} from './api/client.ts'
import {azureFetch} from './api/azure.ts'
import {dropCachePrefixes} from './dataCache.ts'

// Which backend serves the sensor routes (climate + weather): the local API
// (local DB) or the production Azure API (prod DB). Persisted so the choice
// survives reloads and is shared by every sensor page.
export type DataSource = 'local' | 'prod'

const STORAGE_KEY = 'lifetracker.dataSource'

// Only the Vite dev server exposes the switch. Every `vite build` artifact
// (local docker and the Azure deploy alike) compiles this to false, so the
// toggle is hidden and reads are pinned to production.
const SWITCH_ENABLED = import.meta.env.DEV

const listeners = new Set<() => void>()

export function isDataSourceSwitchEnabled(): boolean {
  return SWITCH_ENABLED
}

export function getDataSource(): DataSource {
  if (!SWITCH_ENABLED) return 'prod'
  return localStorage.getItem(STORAGE_KEY) === 'local' ? 'local' : 'prod'
}

export function setDataSource(next: DataSource) {
  if (!SWITCH_ENABLED) return
  if (getDataSource() === next) return
  localStorage.setItem(STORAGE_KEY, next)
  // Cached sensor rows belong to the previous backend/db — drop them so pages
  // refetch from the newly selected source instead of showing stale rows.
  dropCachePrefixes('room-climate:', 'buienradar')
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useDataSource(): DataSource {
  return useSyncExternalStore(subscribe, getDataSource, () => 'prod')
}

// Route a request to the selected backend. Prod goes through the Azure API
// (the dev server proxies it; in a prod build it is the same origin); local
// goes through the normal app API and its own DB.
export function sourceFetch<T>(source: DataSource, path: string, init?: RequestInit): Promise<T | null> {
  return source === 'local' ? apiFetch<T>(path, init) : azureFetch<T>(path, init)
}
