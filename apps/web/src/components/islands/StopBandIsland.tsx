/**
 * StopBandIsland — a Campaign's raised Stop Sign on the Reference's pages,
 * where a table looks its rules up mid-game. Mounted only while somebody is
 * signed in, and it loads the live connection only where this browser knows a
 * Campaign of theirs (`su:last-game`), so nobody else's page grows by it.
 */

import { lazy, Suspense } from 'react'
import { readLastGame } from '../../lib/accountHint'
import { browserStorage } from '../../lib/accountState'
import { clientSwap } from '../../runtime/clientSwap'
import { IslandErrorBoundary } from './IslandErrorBoundary'

const StopBands = lazy(() => import('../../play/StopBands').then(m => ({ default: m.StopBands })))

export function StopBandIsland() {
  if (readLastGame(browserStorage()) === null) return null
  return (
    <IslandErrorBoundary>
      <Suspense fallback={null}>
        <StopBands />
      </Suspense>
    </IslandErrorBoundary>
  )
}

/** The island as Astro hydrates it, swapped in over nothing (`clientSwap`). */
export const StopBandIslandClient = clientSwap('StopBandIsland', StopBandIsland)
