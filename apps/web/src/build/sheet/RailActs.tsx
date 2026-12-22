import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { capsLabel, cn } from '../../components/index'
import { useRailSlot } from './useRailSlot'

/** The acts read in caps, as the rail's links do (ruleset §3.12). */
const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

/**
 * A page's acts (Read | Edit | Play, Share, ⋯) ride
 * the area rail, right-aligned on the line of its links, in the links' own
 * style. Where there is no rail (under 64rem it is the drawer) they stay
 * where they were, the first row of the band, in the same plain style.
 *
 * A portal into the rail's slot (`AppBar`'s `[data-rail-acts]`): the acts keep
 * their handlers and state, only their place changes.
 */
export function RailActs({ children }: { children: ReactNode }) {
  const slot = useRailSlot()
  const acts = <div className={cn('su-rail-acts', CAPS)}>{children}</div>
  return slot ? createPortal(acts, slot) : acts
}
