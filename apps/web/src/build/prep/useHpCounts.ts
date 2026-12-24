import type { Encounter, EncounterOpponent } from 'game-domain/schemas/encounter'
import { useRef, useState } from 'react'
import { useEncounters } from '../../replica/collections'
import type { HpLeft } from './encounter.model'
import { withHp } from './encounter.model'

type Write = (change: (current: Encounter) => Partial<Encounter>) => Promise<void>

/**
 * HP counted on an encounter's rows. A count shows at once, so quick taps each
 * go on from the last, and what is not saved yet goes in one write of its
 * latest values: at most one on its way and one waiting. A refused count
 * leaves the screen again; `write` tells why.
 */
export function useHpCounts(encounterId: string, write: Write) {
  const unsaved = useRef<HpLeft>({})
  const waiting = useRef(false)
  const [counting, setCounting] = useState<HpLeft>({})

  const show = (left: HpLeft) => {
    unsaved.current = left
    setCounting(left)
  }

  const count = (left: HpLeft) => {
    show({ ...unsaved.current, ...left })
    if (waiting.current) return
    waiting.current = true
    let sent: HpLeft = {}
    write(current => {
      waiting.current = false
      sent = unsaved.current
      return { opposition: withHp(current.opposition, sent) }
    })
      .catch(() => undefined)
      .finally(() =>
        show(
          Object.fromEntries(Object.entries(unsaved.current).filter(([id, hp]) => sent[id] !== hp))
        )
      )
  }

  /** The opposition as the screen has it now, for a press that comes later (Undo). */
  const latest = (): readonly EncounterOpponent[] =>
    withHp(useEncounters.getState().get(encounterId)?.opposition ?? [], unsaved.current)

  return { counting, count, latest }
}
