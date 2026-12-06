import {apiFetch} from './client.ts'

export type AppEnv = {
  environment: string
  demo: boolean
}

let cached: Promise<AppEnv> | null = null

// Fetched once per page load; the environment does not change at runtime.
export function getEnv(): Promise<AppEnv> {
  cached ??= apiFetch<AppEnv>('/api/env').then(
    (value) => value ?? { environment: 'Unknown', demo: false },
  )
  return cached
}
