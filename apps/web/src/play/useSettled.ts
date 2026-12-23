import { useEffect, useState } from 'react'

/** How long a part waits for its reads before it is drawn without them. */
const SETTLE_MS = 2000

/**
 * True once `ready` has been, or after `wait`: a room that never answers still
 * has its doors. It holds for one `about`: what is waited for changing (another
 * unit, back online) waits anew.
 */
export function useSettled(ready: boolean, about = '', wait = SETTLE_MS): boolean {
  const [settledFor, setSettledFor] = useState(ready ? about : null)
  const settled = settledFor === about
  useEffect(() => {
    if (settled) return
    if (ready) {
      setSettledFor(about)
      return
    }
    const timer = setTimeout(() => setSettledFor(about), wait)
    return () => clearTimeout(timer)
  }, [ready, settled, about, wait])
  return settled || ready
}
