/** A pilot or a mech as the other's Mini: a Builder pilot's mech, a mech's pilot. */

import type { LinkedUnit } from '../../components/index'
import type { UnitReading } from './unitModel'

/** One side of the pair: its name, its sheet, its live readings. */
export type PairSide = {
  id: string
  name: string
  href?: string | undefined
  readings?: readonly UnitReading[]
}

/**
 * One side of the pair as a Mini of its own kind, with no relation: where the
 * item it hangs on already is the other side (a Builder pilot's mech).
 */
export function pairSide(kind: 'pilot' | 'mech', side: PairSide): LinkedUnit {
  return {
    key: `${kind}:${side.id}`,
    kind,
    name: side.name,
    href: side.href,
    readings: side.readings ?? []
  }
}
