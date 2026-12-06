import {useEffect, useState} from 'react'

// Current time floored to the minute, refreshed on a timer kept in a hook 
// So components never read the clock during render and coverage stays current even when no fetch succeeds
export function useNow(): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 60000) * 60000)
  useEffect(() => {
    const id = window.setInterval(() => setNow(Math.floor(Date.now() / 60000) * 60000), 60000)
    return () => window.clearInterval(id)
  }, [])
  return now
}
