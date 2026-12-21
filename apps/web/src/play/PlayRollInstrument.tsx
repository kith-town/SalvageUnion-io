/**
 * PlayRollInstrument — a roll Play makes in a row (play.md §5, §10): the
 * resolve's Core Mechanic, the Reactor's Heat Check, a Cantina rumour, an
 * NPC's action and its Morale. It is the shared `RollTableInstrument` (EDL
 * R8), open, as the Tables column's `PlayRollTable` draws it: the stamp
 * is the one roll control, and a result is its marked row, the same mark
 * whatever the outcome (ruleset §3.4).
 *
 * Presentational: the host owns the dice, the roll log and what a roll
 * writes, and hands back the die its last roll landed on. Without `onRoll`
 * (offline, not on hand, a down NPC) the stamp only reads.
 */

import type { CSSProperties } from 'react'
import type { RefObjectTable } from 'salvageunion-reference'
import { resultForTable, SalvageUnionReference } from 'salvageunion-reference'
import { digestRollTable, RollTableInstrument, TraitProse } from '../components/index'
import { playCopy } from '../messages/play'
import { usePrivateRolls } from './privateRolls.model'

export type PlayRollInstrumentProps = {
  /** The table rolled on, by its name ("Core Mechanic"): its bands and its accessible name. */
  table: string
  /** The die the host's last roll on it landed on; null before one. */
  roll: number | null
  /** The roll's words: "Roll the Die:" (the default), "Push:", "Heat Check:". */
  stamp?: string
  /** Roll it; absent, the stamp only reads. */
  onRoll?: () => void
  /** What a key or a prompt presses it as (`data-play-roll`): roll, push, heat (r6 A13). */
  pressAs?: 'roll' | 'push' | 'heat'
  /** Why there is nothing to roll now (no area to salvage): the roll stands as a Button, off. */
  off?: string | undefined
}

export function PlayRollInstrument({
  table,
  roll,
  stamp,
  onRoll,
  off,
  pressAs
}: PlayRollInstrumentProps) {
  // The Mediator's Private rolls is on: a plain roll says it stays theirs (r6 B10).
  const privately = usePrivateRolls()
  const data = SalvageUnionReference.RollTables.getByName(table)?.table as
    | RefObjectTable
    | undefined
  const rows = data ? digestRollTable(data) : []
  const key = roll === null || !data ? null : resultForTable(data, roll).key || null
  const instrument = (
    <RollTableInstrument
      name={table}
      size="mini"
      stamp={privately && stamp === undefined ? playCopy('rollPrivatelyStamp') : stamp}
      onRoll={onRoll}
      off={off}
      // The bar names the table it rolls on, as the Tables column's does.
      title={table}
      table={{
        kind: 'bands',
        rows: rows.map(row => ({ ...row, value: <TraitProse text={row.value} /> })),
        mark: key === null || roll === null ? undefined : { key, roll }
      }}
    />
  )
  return pressAs === undefined ? (
    instrument
  ) : (
    <div data-play-roll={pressAs} style={CONTENTS}>
      {instrument}
    </div>
  )
}

/** A wrapper that only marks: no box of its own. */
const CONTENTS = { display: 'contents' } satisfies CSSProperties
