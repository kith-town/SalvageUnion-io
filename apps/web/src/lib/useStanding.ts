import { useEffect, useRef } from 'react'

/**
 * What a component holds as it stands now, for work that lands after a wait
 * (dice in the air, `rollSuspense.ts`): the latest render's `value`, or null
 * once the component is gone.
 */
export function useStanding<T>(value: T): { readonly current: T | null } {
  const standing = useRef<T | null>(value)
  standing.current = value
  useEffect(() => {
    standing.current = value
    return () => {
      standing.current = null
    }
  })
  return standing
}
