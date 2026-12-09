import {useEffect, useState} from 'react'
import {getEnv, type AppEnv} from './api/env.ts'

type EnvState = {
  environment: string
  demo: boolean
  ready: boolean
}

// Resolves the backend environment once. `ready` stays false until the answer
// arrives so callers can avoid flashing an enabled control that then disables.
export function useEnv(): EnvState {
  const [env, setEnv] = useState<AppEnv | null>(null)

  useEffect(() => {
    let active = true
    getEnv()
      .then((value) => {
        if (active) setEnv(value)
      })
      .catch(() => {
        if (active) setEnv({ environment: 'Unknown', demo: false })
      })
    return () => {
      active = false
    }
  }, [])

  return { environment: env?.environment ?? 'Unknown', demo: env?.demo ?? false, ready: env !== null }
}
