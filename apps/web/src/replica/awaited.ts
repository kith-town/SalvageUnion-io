/**
 * What a page still waits on: each read it shows (`useGamesQuery`,
 * `useTableRead`, `useMe`, `useWorkerRead`) says so here until its first
 * answer, to the `Together` around it (`components/shared/Together.tsx`),
 * which shows the page's parts at once rather than as each lands.
 */

import { createContext, useContext, useLayoutEffect } from 'react'

/** Counts one more part waiting; the returned function counts it off. */
export type Hold = () => () => void

export const AwaitedContext = createContext<Hold | null>(null)

/** While `waiting`, the `Together` around this component holds its parts. */
export function useAwaited(waiting: boolean): void {
  const hold = useContext(AwaitedContext)
  // A layout effect, so a page with everything in hand is known to be before it is painted.
  useLayoutEffect(() => (waiting && hold !== null ? hold() : undefined), [waiting, hold])
}

/** Whether a `Together` stands around this component: outside one nothing waits. */
export function useIsHeld(): boolean {
  return useContext(AwaitedContext) !== null
}
