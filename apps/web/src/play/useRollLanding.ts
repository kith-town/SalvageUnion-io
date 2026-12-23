import type { RefObject } from 'react'
import { useEffect, useRef } from 'react'
import { diceInTheAir } from '../lib/rollSuspense'

type Press = 'roll' | 'push'

/**
 * A resolve's presses, held until their dice land: `landing` is what each does
 * as the resolve stands (set every render), and `turn` which resolve is on show,
 * by number, so one left meanwhile spends and rolls nothing. `paying` is true
 * while its cost is being paid; `shown` names the resolve and what it rolled, which another
 * screen of the same seat can change.
 */
export function useRollLanding(
  paying: RefObject<boolean>,
  shown: string
): {
  turn: RefObject<number>
  landing: RefObject<Partial<Record<Press, () => void>>>
  /** `still`: whether the press may go ahead, asked once the dice land. */
  afterTheDice: (press: Press, still?: () => boolean) => Promise<void>
} {
  const turn = useRef(0)
  const latest = useRef(shown)
  latest.current = shown
  const landing = useRef<Partial<Record<Press, () => void>>>({})
  landing.current = {}
  useEffect(
    () => () => {
      turn.current += 1
    },
    []
  )
  return {
    turn,
    landing,
    afterTheDice: async (press, still) => {
      if (paying.current) return
      const began = turn.current
      await diceInTheAir()
      if (turn.current !== began || latest.current !== shown || still?.() === false) return
      landing.current[press]?.()
    }
  }
}
