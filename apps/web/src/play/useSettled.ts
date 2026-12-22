import { useEffect, useState } from 'react'

/** How long a part waits for its reads before it is drawn without them. */
const SETTLE_MS = 2000

/** True once `ready` has been, or after `SETTLE_MS`: a room that never answers still has its doors. */
export function useSettled(ready: boolean): boolean {
  const [settled, setSettled] = useState(ready)
  useEffect(() => {
    if (settled) return
    if (ready) {
      setSettled(true)
      return
    }
    const timer = setTimeout(() => setSettled(true), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [ready, settled])
  return settled || ready
}
