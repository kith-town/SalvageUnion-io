/**
 * Where the Starter Kit is, kept whole in the address: the crew picked, who of
 * it, and the step. So the browser's Back is one step back, a sheet opened from
 * a step comes back to it, and signing in to finish returns to the same picks.
 */

import type { StarterRosterId } from '../../lib/starterSet/starterTemplates'
import { STARTER_ROSTERS, starterRoster } from '../../lib/starterSet/starterTemplates'

/** `who` for the whole crew; anything else is one pilot's template id. */
export const WHOLE_CREW = 'crew'

export type StarterKitSearch = {
  crew?: StarterRosterId
  who?: string
  /** From 1, as the steps are read out. */
  step?: number
}

/** `/starter?copy=` as it was before the Starter Kit: a crew's copy, asked for at once. */
const OLD_COPY: Record<string, StarterRosterId> = { crew: 'starter-set', quickstart: 'quickstart' }

/** The address read back: a pick that names nothing is dropped, and no step outruns its picks. */
export function readStarterKitSearch(search: Record<string, unknown>): StarterKitSearch {
  const old = typeof search.copy === 'string' ? OLD_COPY[search.copy] : undefined
  if (old !== undefined) return { crew: old, who: WHOLE_CREW, step: 3 }
  const crew = STARTER_ROSTERS.find(r => r.id === search.crew)?.id
  if (crew === undefined) return {}
  const who =
    search.who === WHOLE_CREW || starterRoster(crew).pilots.some(pilot => pilot.id === search.who)
      ? (search.who as string)
      : undefined
  const asked = Math.trunc(Number(search.step ?? 1)) || 1
  const step = Math.min(Math.max(asked, 1), who === undefined ? 2 : 3)
  return { crew, ...(who === undefined ? {} : { who }), ...(step === 1 ? {} : { step }) }
}

/** The Starter Kit's address, at these picks. */
export function starterKitPath(search: StarterKitSearch): string {
  const params = new URLSearchParams(
    Object.entries(search).map(([key, value]): [string, string] => [key, String(value)])
  )
  return params.size === 0 ? '/starter' : `/starter?${params}`
}
