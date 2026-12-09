import {apiFetch} from './client.ts'

export type AppEnv = {
  environment: string
  demo: boolean
}

let cached: Promise<AppEnv> | null = null

// Fetched once per page load on success. A failure is not cached, so the next
// caller retries instead of being stuck with a bad answer for the session.
export function getEnv(): Promise<AppEnv> {
  cached ??= apiFetch<AppEnv>('/api/env').then(
    (value) => {
      if (!value) throw new Error('Empty /api/env response')
      return value
    },
  )
  return cached.catch((reason: unknown) => {
    cached = null
    throw reason
  })
}
